// Shared ERP data layer — robust Yahoo Finance fetch.
//
// Why: Yahoo rate-limits / blocks many cloud server IPs (Render, Railway, etc.) with
// HTTP 429 or 401 "Invalid Crumb". Google AI Studio runs on Google Cloud, which Yahoo
// usually lets through, so the same code "works there, fails on Render".
//
// What this does (data is unchanged, only HOW it is fetched):
//  1. Browser-like headers + Yahoo session cookie (from fc.yahoo.com) + crumb, sent with every call.
//  2. On 429 / 5xx / 401: wait (Retry-After or backoff 1.5s, 4s, 8s), refresh cookie+crumb, retry.
//  3. Global cool-down: after a 429 all requests pause a bit so we stop hammering Yahoo.
//  4. Counts every status so /api/erp/yahoo-status and the scan banner can say WHY stocks failed.

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

let cookie = '';
let crumb = '';
let sessionAt = 0;
let sessionPromise: Promise<void> | null = null;
let coolDownUntil = 0;

const stats = { ok: 0, http429: 0, http401: 0, http404: 0, http5xx: 0, otherHttp: 0, network: 0, retries: 0, lastError: '' as string, lastErrorAt: '' as string };

function note(kind: keyof typeof stats, msg?: string) {
  (stats as any)[kind]++;
  if (msg) { stats.lastError = msg; stats.lastErrorAt = new Date().toISOString(); }
}

async function refreshSession(force = false): Promise<void> {
  if (!force && cookie && Date.now() - sessionAt < 30 * 60 * 1000) return;
  if (sessionPromise) return sessionPromise;
  sessionPromise = (async () => {
    try {
      const r = await fetch('https://fc.yahoo.com/', { headers: { 'User-Agent': UA }, redirect: 'manual' });
      const set = (r.headers as any).getSetCookie?.() ?? [r.headers.get('set-cookie') ?? ''];
      const c = set.map((s: string) => s.split(';')[0]).filter(Boolean).join('; ');
      if (c) cookie = c;
      const cr = await fetch('https://query2.finance.yahoo.com/v1/test/getcrumb', { headers: { 'User-Agent': UA, Cookie: cookie } });
      if (cr.ok) {
        const t = (await cr.text()).trim();
        if (t && !t.includes('<') && t.length < 40) crumb = t;
      }
      sessionAt = Date.now();
    } catch (e: any) {
      console.warn('[yahoo] session refresh failed:', e?.message || e);
    } finally {
      sessionPromise = null;
    }
  })();
  return sessionPromise;
}

function withCrumb(url: string) {
  if (!crumb || url.includes('crumb=')) return url;
  return url + (url.includes('?') ? '&' : '?') + 'crumb=' + encodeURIComponent(crumb);
}

/** Drop-in replacement for fetch(url, { headers }) on Yahoo URLs. Returns the final Response. */
export async function yahooFetch(url: string, headers: Record<string, string> = {}, maxTries = 4): Promise<Response> {
  await refreshSession();
  let last: Response | null = null;
  for (let attempt = 0; attempt < maxTries; attempt++) {
    const wait = coolDownUntil - Date.now();
    if (wait > 0) await sleep(wait);
    try {
      const res = await fetch(withCrumb(url), {
        headers: { 'User-Agent': UA, 'Accept': 'application/json, text/plain, */*', 'Accept-Language': 'en-US,en;q=0.9', ...headers, ...(cookie ? { Cookie: cookie } : {}) },
      });
      if (res.ok) { note('ok'); return res; }
      last = res;
      const s = res.status;
      if (s === 404) { note('http404', `404 for ${url.split('?')[0]}`); return res; }          // symbol not on Yahoo — no retry
      if (s === 429) note('http429', 'HTTP 429 Too Many Requests — Yahoo is rate-limiting this server IP');
      else if (s === 401 || s === 403) note('http401', `HTTP ${s} — Yahoo cookie/crumb rejected`);
      else if (s >= 500) note('http5xx', `HTTP ${s} from Yahoo`);
      else { note('otherHttp', `HTTP ${s} from Yahoo`); return res; }

      if (attempt === maxTries - 1) break;
      stats.retries++;
      const ra = Number(res.headers.get('retry-after'));
      const backoff = ra > 0 ? Math.min(ra * 1000, 30000) : [1500, 4000, 8000][attempt] ?? 8000;
      if (s === 429) coolDownUntil = Date.now() + backoff;
      if (s === 401 || s === 403 || s === 429) await refreshSession(true);
      await sleep(backoff);
    } catch (e: any) {
      note('network', `Network error: ${e?.message || e}`);
      if (attempt === maxTries - 1) throw e;
      stats.retries++;
      await sleep(1500 * (attempt + 1));
    }
  }
  return last as Response;
}

export function yahooStatus() {
  return { ...stats, hasCookie: !!cookie, hasCrumb: !!crumb, coolingDownMs: Math.max(0, coolDownUntil - Date.now()) };
}

/** One-line Hinglish reason for the UI when stocks fail. */
export function yahooFailHint(): string | null {
  if (stats.http429 > 0) return `Yahoo ne is server ka IP rate-limit kiya (HTTP 429 x${stats.http429}). Thodi der baad dobara chalao, ya Google Cloud Run pe deploy karo.`;
  if (stats.http401 > 0) return `Yahoo ne cookie/crumb reject kiya (HTTP 401/403 x${stats.http401}).`;
  if (stats.network > 0) return `Network error (${stats.lastError}).`;
  if (stats.http5xx > 0) return `Yahoo server error (5xx x${stats.http5xx}).`;
  return null;
}
