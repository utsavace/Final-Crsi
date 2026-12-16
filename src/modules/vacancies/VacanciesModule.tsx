// ERP module: Govt Vacancies — results of the Python Vacancy Scanner v2 (PSC / Central / Other).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square, Upload, Download, RotateCcw, Briefcase, ExternalLink, Search } from 'lucide-react';

type Group = 'psc' | 'central' | 'other';
interface Report { title: string; stats: string; rows: string[][]; source: string; updatedAt: string; }
interface Env { scannerDir: string; scannerFound: boolean; python: string | null; depsOk: boolean; setupDone: boolean; canRun: boolean; }
interface Job { running: boolean; what: string | null; startedAt: string | null; endedAt: string | null; exitCode: number | null; log: string[]; }

const BG = '#0f1117', CARD = '#161b27', BORDER = '#2a2d3a', DIM = '#94a3b8', MUTED = '#cbd5e1';
const GREEN = '#22c55e', RED = '#ef4444', AMBER = '#f59e0b', PURPLE = '#6366f1';
const mono: React.CSSProperties = { fontFamily: 'JetBrains Mono, monospace' };
const input: React.CSSProperties = { background: '#0d1018', border: `1px solid ${BORDER}`, borderRadius: 8, color: '#f1f5f9', padding: '7px 10px', fontSize: 13, outline: 'none' };
const TABS: [Group, string][] = [['psc', '🏛️ State PSC (9)'], ['central', '🏢 Central / Institutes / Universities'], ['other', '🌐 Other websites']];
// column indexes (vacscan/report.py COLS)
const I = { org: 0, post: 1, last: 2, type: 3, total: 4, elig: 5, age: 6, pub: 7, advt: 8, status: 9, conf: 10, verified: 11, isNew: 12, link: 13 };

async function readJson(res: Response) {
  const t = await res.text();
  if (!t.trim()) throw new Error(`Server ne khaali jawab diya (HTTP ${res.status})`);
  try { return JSON.parse(t); } catch { throw new Error(`HTTP ${res.status}: ${t.slice(0, 120)}`); }
}
// same sort key as the scanner's HTML page: dd-mm-yyyy -> yyyymmdd, empty last date goes last
const key = (r: string[], i: number) => { const v = r[i] ?? ''; const m = /^(\d\d)-(\d\d)-(\d{4})$/.exec(v); return m ? m[3] + m[2] + m[1] : (i === I.last ? '9' : '') + v.toLowerCase(); };
const confColor = (c: string) => c === 'High' ? GREEN : c === 'Medium' ? AMBER : c === 'Low' ? RED : DIM;
const csvCell = (s: string) => /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;

const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { color?: string; dark?: boolean }> = ({ color = PURPLE, dark, style, ...p }) => (
  <button {...p} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 12px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: p.disabled ? 'not-allowed' : 'pointer', opacity: p.disabled ? 0.5 : 1,
    background: color, color: dark ? '#000' : 'white', border: 'none', whiteSpace: 'nowrap', ...style }} />
);

export default function VacanciesModule() {
  const [tab, setTab] = useState<Group>('psc');
  const [cols, setCols] = useState<string[]>([]);
  const [reports, setReports] = useState<Record<Group, Report | null>>({ psc: null, central: null, other: null });
  const [env, setEnv] = useState<Env | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [q, setQ] = useState(''); const [type, setType] = useState(''); const [conf, setConf] = useState(''); const [onlyNew, setOnlyNew] = useState(false);
  const [sort, setSort] = useState<{ i: number; asc: boolean }>({ i: I.last, asc: true });
  const [insecure, setInsecure] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const logRef = useRef<HTMLDivElement | null>(null);

  const load = async () => {
    try {
      const d = await readJson(await fetch('/api/vacancies/latest'));
      setCols(d.cols); setReports(d.reports);
    } catch (e: any) { setErr(e.message); }
  };
  const loadJob = () => fetch('/api/vacancies/run-status').then(readJson).then(setJob).catch(() => {});
  useEffect(() => { load(); loadJob(); fetch('/api/vacancies/env').then(readJson).then(setEnv).catch(() => {}); }, []);
  useEffect(() => {
    if (!job?.running) return;
    const t = setInterval(async () => {
      const j = await fetch('/api/vacancies/run-status').then(readJson).catch(() => null);
      if (j) { setJob(j); if (!j.running) load(); }
    }, 3000);
    return () => clearInterval(t);
  }, [job?.running]);
  useEffect(() => { logRef.current?.scrollTo(0, logRef.current.scrollHeight); }, [job?.log?.length]);

  const run = async (what: string) => {
    setErr(null);
    try {
      const res = await fetch(`/api/vacancies/run?what=${what}${insecure ? '&insecure=1' : ''}`, { method: 'POST' });
      const d = await readJson(res);
      if (!res.ok) throw new Error(d.error);
      loadJob();
    } catch (e: any) { setErr(e.message); }
  };
  const stop = async () => { await fetch('/api/vacancies/stop', { method: 'POST' }).catch(() => {}); setTimeout(loadJob, 1000); };

  const upload = async (f: File) => {
    setErr(null); setMsg(null);
    try {
      const n = f.name.toLowerCase();
      const guess = n.includes('psc') ? '' : n.includes('central') ? '' : n.includes('other') ? '' : tab;
      const res = await fetch(`/api/vacancies/upload?name=${encodeURIComponent(f.name)}${guess ? `&group=${guess}` : ''}`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: await f.text() });
      const d = await readJson(res);
      if (!d.success) throw new Error(d.error);
      setMsg(`${f.name}: ${d.count} vacancies ${d.group.toUpperCase()} me load ho gayi.`);
      setTab(d.group); await load();
    } catch (e: any) { setErr(`Upload fail: ${e.message}`); }
  };

  const rep = reports[tab];
  const rows = useMemo(() => {
    if (!rep) return [];
    const s = q.toLowerCase();
    return rep.rows.filter(r => (!type || r[I.type] === type) && (!conf || r[I.conf] === conf) && (!onlyNew || r[I.isNew] === 'NEW') && (!s || r.join(' ').toLowerCase().includes(s)))
      .sort((a, b) => (key(a, sort.i) < key(b, sort.i) ? -1 : 1) * (sort.asc ? 1 : -1));
  }, [rep, q, type, conf, onlyNew, sort]);

  const downloadCsv = () => {
    const text = '﻿' + [cols, ...rows].map(r => r.map(c => csvCell(c ?? '')).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = `vacancies_${tab}.csv`; a.click();
  };

  const showCols = [I.org, I.post, I.last, I.type, I.total, I.elig, I.age, I.pub, I.advt, I.status, I.conf, I.isNew, I.link];

  return (
    <div className="min-h-screen" style={{ background: BG, color: '#f1f5f9' }}>
      <header style={{ background: CARD, borderBottom: `1px solid ${BORDER}`, padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 36, height: 36, background: 'linear-gradient(135deg, #f59e0b, #ef4444)', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Briefcase size={18} color="white" /></div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Govt Vacancies <span style={{ color: '#818cf8', fontStyle: 'italic', fontWeight: 400 }}>Scanner v2</span></div>
            <div style={{ fontSize: 11, color: DIM }}>Sirf khuli vacancies: last date aaj ya aage, ya last date na mile to pichhle 20 din me publish</div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Btn color="#1e2030" onClick={load}><RotateCcw size={13} /> Reload</Btn>
          <Btn color="#1e2030" onClick={() => fileRef.current?.click()} title="results folder se latest_psc.html / latest_central.html / latest_other.html ya .csv"><Upload size={13} /> Upload result</Btn>
          <input ref={fileRef} type="file" accept=".html,.htm,.csv" multiple style={{ display: 'none' }}
            onChange={async e => { for (const f of Array.from(e.target.files || [])) await upload(f); e.target.value = ''; }} />
          <Btn color="#1e2030" onClick={downloadCsv} disabled={!rows.length}><Download size={13} /> CSV</Btn>
        </div>
      </header>

      <main style={{ padding: '18px 20px' }}>
        {err && <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, fontSize: 12, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', color: '#fca5a5' }}>⚠ {err}</div>}
        {msg && <div style={{ marginBottom: 12, padding: '10px 14px', borderRadius: 8, fontSize: 12, background: 'rgba(34,197,94,0.08)', border: '1px solid rgba(34,197,94,0.3)', color: '#86efac' }}>✓ {msg}</div>}

        {/* Run panel */}
        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
          {env?.canRun ? (
            <>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ fontSize: 13, fontWeight: 600, marginRight: 4 }}>Scan chalao:</span>
                {job?.running ? <Btn color={RED} onClick={stop}><Square size={13} /> Stop ({job.what})</Btn> : (<>
                  <Btn color="#14b8a6" dark onClick={() => run('psc')}><Play size={13} /> PSC (10-30 min)</Btn>
                  <Btn color="#14b8a6" dark onClick={() => run('other')}><Play size={13} /> Other (30-90 min)</Btn>
                  <Btn color="#14b8a6" dark onClick={() => run('central')}><Play size={13} /> Central</Btn>
                  <Btn color={PURPLE} onClick={() => run('all')}><Play size={13} /> All (1-3 ghante)</Btn>
                  <label style={{ fontSize: 12, color: DIM, display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={insecure} onChange={e => setInsecure(e.target.checked)} /> broken SSL sites bhi (--insecure)</label>
                </>)}
              </div>
              <div style={{ fontSize: 11, color: DIM, marginTop: 6 }}>Python: <span style={mono}>{env.python}</span> · Folder: <span style={mono}>{env.scannerDir}</span>
                {!env.setupDone && <span style={{ color: AMBER }}> · Pehli baar folder me <b>setup_windows.bat</b> chalao (browser + OCR ke liye)</span>}</div>
              {job && job.log.length > 0 && (
                <div ref={logRef} style={{ marginTop: 10, maxHeight: 220, overflowY: 'auto', background: '#0a0c12', border: `1px solid ${BORDER}`, borderRadius: 8, padding: 10, fontSize: 11, color: MUTED, whiteSpace: 'pre-wrap', ...mono }}>
                  {job.log.join('\n')}
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize: 12, color: DIM, lineHeight: 1.6 }}>
              <b style={{ color: MUTED }}>Is server pe scan nahi chal sakta</b> (Python + browser + OCR chahiye, jo Render / AI Studio pe nahi hai).
              Scan apne PC pe chalao: ya to ERP PC pe <span style={mono}>npm run dev</span> se kholo (tab yahin Run button aa jayega), ya scanner folder ka <span style={mono}>run_psc.bat</span> chalao aur
              <span style={mono}> results\latest_psc.html</span> (ya central / other) yahan <b>Upload result</b> se daal do.
              {env && !env.scannerFound && <div style={{ color: AMBER }}>Scanner folder nahi mila: {env.scannerDir}</div>}
              {env && env.scannerFound && env.python && !env.depsOk && <div style={{ color: AMBER }}>Python mila par packages nahi. Agar ye aapka PC hai to <span style={mono}>{env.scannerDir}\setup_windows.bat</span> ek baar chalao, phir ERP restart karo.</div>}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', gap: 4, borderBottom: `1px solid ${BORDER}`, flexWrap: 'wrap' }}>
          {TABS.map(([g, label]) => (
            <button key={g} onClick={() => setTab(g)} style={{ padding: '10px 18px', fontSize: 13, fontWeight: 600, cursor: 'pointer', border: 'none', borderRadius: '8px 8px 0 0',
              background: tab === g ? CARD : 'transparent', color: tab === g ? '#f1f5f9' : '#64748b', borderBottom: tab === g ? '2px solid #f59e0b' : '2px solid transparent' }}>
              {label}
              <span style={{ marginLeft: 6, background: '#1e2030', borderRadius: 10, padding: '1px 7px', fontSize: 11, color: tab === g ? AMBER : '#475569' }}>{reports[g]?.rows.length ?? 0}</span>
              {!!reports[g]?.rows.filter(r => r[I.isNew] === 'NEW').length && <span style={{ marginLeft: 4, fontSize: 10, color: GREEN }}>+{reports[g]!.rows.filter(r => r[I.isNew] === 'NEW').length} new</span>}
            </button>
          ))}
        </div>

        <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderTop: 'none', borderRadius: '0 0 12px 12px', padding: 14 }}>
          {!rep ? (
            <p style={{ fontSize: 13, color: DIM, padding: '30px 0', textAlign: 'center' }}>Is group ka koi result nahi hai. Scan chalao ya <b>Upload result</b> se latest_{tab}.html daalo.</p>
          ) : (<>
            <div style={{ fontSize: 12, color: DIM, marginBottom: 10 }}>
              {rep.title && <div style={{ color: MUTED, fontWeight: 600, fontSize: 13 }}>{rep.title}</div>}
              {rep.stats && <div>{rep.stats}</div>}
              <div style={{ fontSize: 11 }}>Source: {rep.source} · {new Date(rep.updatedAt).toLocaleString('en-IN')}</div>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
              <div style={{ position: 'relative' }}><Search size={13} style={{ position: 'absolute', left: 9, top: 10, color: DIM }} />
                <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search post / organisation / eligibility" style={{ ...input, paddingLeft: 28, width: 300 }} /></div>
              <select value={type} onChange={e => setType(e.target.value)} style={input}><option value="">All types</option><option>Regular</option><option>Contract</option><option>Both / mixed</option><option>Not clear</option></select>
              <select value={conf} onChange={e => setConf(e.target.value)} style={input}><option value="">All confidence</option><option>High</option><option>Medium</option><option>Low</option></select>
              <label style={{ fontSize: 12, color: DIM, display: 'flex', gap: 4, alignItems: 'center' }}><input type="checkbox" checked={onlyNew} onChange={e => setOnlyNew(e.target.checked)} /> only NEW</label>
              <span style={{ fontSize: 12, color: DIM, marginLeft: 'auto' }}>{rows.length} dikh rahi hain</span>
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead><tr>{showCols.map(i => (
                  <th key={i} onClick={() => setSort(s => ({ i, asc: s.i === i ? !s.asc : true }))}
                    style={{ position: 'sticky', top: 0, background: '#1a1f2e', textAlign: 'left', padding: '8px', fontSize: 11, fontWeight: 600, color: sort.i === i ? '#818cf8' : DIM, cursor: 'pointer', whiteSpace: 'nowrap', borderBottom: `1px solid ${BORDER}` }}>
                    {cols[i] ?? ''}{sort.i === i ? (sort.asc ? ' ↑' : ' ↓') : ''}</th>))}</tr></thead>
                <tbody>
                  {rows.map((r, k) => (
                    <tr key={k} style={{ borderBottom: '1px solid #1e2234', background: r[I.isNew] === 'NEW' ? 'rgba(34,197,94,0.04)' : undefined }}>
                      {showCols.map(i => (
                        <td key={i} style={{ padding: '7px 8px', verticalAlign: 'top', maxWidth: i === I.elig ? 360 : i === I.post ? 300 : 220,
                          color: i === I.conf ? confColor(r[i]) : i === I.org || i === I.post ? '#f1f5f9' : MUTED, fontWeight: i === I.post || i === I.last ? 600 : 400, whiteSpace: i === I.last || i === I.pub ? 'nowrap' : undefined }}>
                          {i === I.link ? (r[i] ? <a href={r[i]} target="_blank" rel="noopener noreferrer" style={{ color: '#818cf8', display: 'inline-flex', gap: 3, alignItems: 'center' }}>open <ExternalLink size={11} /></a> : '')
                            : i === I.isNew ? (r[i] === 'NEW' ? <span style={{ background: 'rgba(34,197,94,0.15)', color: GREEN, padding: '1px 6px', borderRadius: 9, fontSize: 11 }}>NEW</span> : '')
                            : r[i]}
                        </td>))}
                    </tr>))}
                </tbody>
              </table>
            </div>
          </>)}
        </div>
        <p style={{ fontSize: 11, color: '#334155', textAlign: 'center', marginTop: 12 }}>Rules-based scanner hai. Important job ka official link khol ke ek baar zaroor dekho (Confidence column).</p>
      </main>
    </div>
  );
}
