// Google News RSS headlines — same query and cleaning as the user's nifty500_sentiment_gn.py / stock.py.
const HEADERS = { 'User-Agent': 'Mozilla/5.0' };

// Python: re.sub(r"\b(Limited|Ltd\.?)\b", "", n, flags=re.I).strip()
export function cleanName(n: string): string {
  return n.replace(/\b(Limited|Ltd\.?)\b/gi, '').trim();
}

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Parse <item><title> from RSS XML (like ElementTree root.iter("item") + findtext("title")). */
export function parseRssTitles(xml: string): string[] {
  const titles: string[] = [];
  const itemRe = /<item\b[^>]*>([\s\S]*?)<\/item>/g;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml))) {
    const t = /<title\b[^>]*>([\s\S]*?)<\/title>/.exec(m[1]);
    if (!t) continue;
    let title = decodeEntities(t[1]);
    title = title.replace(/\s+-\s+[^-]+$/, '').trim();   // " - Source" hatao
    if (title) titles.push(title);
  }
  return titles;
}

/**
 * Returns unique headlines (max `max`) or null when the request failed (script: "request fail, baad mein retry hoga").
 * query: `"<name>" stock when:<days>d`
 */
export async function getTitles(name: string, days = 7, max = 15, clean = true): Promise<string[] | null> {
  const q = `"${clean ? cleanName(name) : name}" stock when:${days}d`;
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-IN&gl=IN&ceid=IN:en`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20000);
  try {
    const r = await fetch(url, { headers: HEADERS, signal: ctrl.signal });
    if (r.status !== 200) return null;
    const titles = parseRssTitles(await r.text());
    return Array.from(new Set(titles)).slice(0, max);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
