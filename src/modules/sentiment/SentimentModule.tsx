// ERP module: News Sentiment — FinBERT score on Google News headlines (Nifty 500 + single stock).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Square, Search, Download, Upload, Loader2, Newspaper, RotateCcw } from 'lucide-react';

interface Row { symbol: string; name: string; headlines: number; score: number | null; scanned_at?: string; }
interface Summary { withNews: number; average: number | null; bullish: number; bearish: number; neutral: number; mostNegative: Row[]; mostPositive: Row[]; }
interface Headline { title: string; positive: number; negative: number; neutral: number; score: number; }
interface StockRes { name: string; symbol: string | null; days: number; headlines: Headline[]; average: number | null; mood: string | null; note?: string; }

const BG = '#0f1117', CARD = '#161b27', BORDER = '#2a2d3a', DIM = '#94a3b8', MUTED = '#cbd5e1';
const GREEN = '#22c55e', RED = '#ef4444', AMBER = '#f59e0b', PURPLE = '#6366f1';
const mono: React.CSSProperties = { fontFamily: 'JetBrains Mono, monospace' };

const scoreColor = (s: number | null) => s === null ? DIM : s > 0.2 ? GREEN : s < -0.2 ? RED : AMBER;
const fmt = (s: number | null, d = 3) => s === null ? '—' : (s > 0 ? '+' : '') + s.toFixed(d);
const moodOf = (s: number | null) => s === null ? 'NO NEWS' : s > 0.2 ? 'BULLISH' : s < -0.2 ? 'BEARISH' : 'NEUTRAL';

async function readJson(res: Response) {
  const t = await res.text();
  if (!t.trim()) throw new Error(`Server ne khaali jawab diya (HTTP ${res.status})`);
  try { return JSON.parse(t); } catch { throw new Error(`HTTP ${res.status}: ${t.slice(0, 120)}`); }
}

function summarize(rows: Row[]): Summary {
  const df = rows.filter(r => r.score !== null) as (Row & { score: number })[];
  const good = df.filter(r => r.headlines >= 3).sort((a, b) => a.score - b.score);
  return {
    withNews: df.length,
    average: df.length ? +(df.reduce((s, r) => s + r.score, 0) / df.length).toFixed(3) : null,
    bullish: df.filter(r => r.score > 0.2).length, bearish: df.filter(r => r.score < -0.2).length,
    neutral: df.filter(r => r.score >= -0.2 && r.score <= 0.2).length,
    mostNegative: good.slice(0, 10), mostPositive: good.slice(-10).reverse(),
  };
}

const Card: React.FC<{ title: string; right?: React.ReactNode; children: React.ReactNode }> = ({ title, right, children }) => (
  <div style={{ background: CARD, border: `1px solid ${BORDER}`, borderRadius: 12, marginBottom: 16 }}>
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 16px', borderBottom: `1px solid ${BORDER}`, gap: 8, flexWrap: 'wrap' }}>
      <span style={{ fontSize: 14, fontWeight: 600 }}>{title}</span>{right}
    </div>
    <div style={{ padding: 16 }}>{children}</div>
  </div>
);

const Btn: React.FC<React.ButtonHTMLAttributes<HTMLButtonElement> & { color?: string; dark?: boolean }> = ({ color = PURPLE, dark, style, ...p }) => (
  <button {...p} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '7px 14px', borderRadius: 8, fontSize: 12, fontWeight: 600, cursor: p.disabled ? 'not-allowed' : 'pointer', opacity: p.disabled ? 0.5 : 1,
    background: color, color: dark ? '#000' : 'white', border: 'none', ...style }} />
);

const input: React.CSSProperties = { background: '#0d1018', border: `1px solid ${BORDER}`, borderRadius: 8, color: '#f1f5f9', padding: '7px 10px', fontSize: 13, outline: 'none' };

export default function SentimentModule() {
  const [rows, setRows] = useState<Row[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [model, setModel] = useState<any>(null);

  // single stock
  const [q, setQ] = useState('RELIANCE');
  const [qDays, setQDays] = useState(7);
  const [stock, setStock] = useState<StockRes | null>(null);
  const [stockBusy, setStockBusy] = useState(false);

  // scan
  const [days, setDays] = useState(7);
  const [resume, setResume] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [prog, setProg] = useState({ i: 0, total: 0, sym: '' });
  const [failed, setFailed] = useState<string[]>([]);
  const esRef = useRef<EventSource | null>(null);

  // table
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ k: keyof Row; dir: 1 | -1 }>({ k: 'score', dir: -1 });
  const fileRef = useRef<HTMLInputElement | null>(null);

  const loadLatest = async () => {
    try {
      const d = await readJson(await fetch('/api/sentiment/latest'));
      if (d.success) { setRows(d.rows); setUpdatedAt(d.updatedAt); }
    } catch (e: any) { setErr(e.message); }
  };
  const loadStatus = () => fetch('/api/sentiment/status').then(readJson).then(setModel).catch(() => {});
  useEffect(() => { loadLatest(); loadStatus(); }, []);

  const analyze = async () => {
    if (!q.trim()) return;
    setStockBusy(true); setErr(null); setStock(null);
    try {
      const res = await fetch(`/api/sentiment/stock?q=${encodeURIComponent(q.trim())}&days=${qDays}`);
      const d = await readJson(res);
      if (!res.ok) throw new Error(d.error || 'Fail');
      setStock(d);
    } catch (e: any) { setErr(e.message); }
    finally { setStockBusy(false); loadStatus(); }
  };

  const startScan = () => {
    if (scanning) return;
    setErr(null); setFailed([]); setScanning(true);
    if (!resume) setRows([]);
    const es = new EventSource(`/api/sentiment/scan?days=${days}${resume ? '&resume=1' : ''}`);
    esRef.current = es;
    es.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.type === 'start') setProg({ i: 0, total: m.total, sym: '' });
      else if (m.type === 'progress') setProg({ i: m.i, total: m.total, sym: m.sym });
      else if (m.type === 'result') setRows(prev => [...prev.filter(r => r.symbol !== m.symbol), m]);
      else if (m.type === 'error') { setErr(m.error); }
      else if (m.type === 'done') { setFailed(m.failed || []); }
      if (m.type === 'done' || m.type === 'error') { es.close(); esRef.current = null; setScanning(false); loadLatest(); loadStatus(); }
    };
    es.onerror = () => { es.close(); esRef.current = null; setScanning(false); loadLatest(); };
  };
  const stopScan = () => { esRef.current?.close(); esRef.current = null; setScanning(false); setTimeout(loadLatest, 500); };

  const upload = async (f: File) => {
    setErr(null);
    try {
      const d = await readJson(await fetch('/api/sentiment/upload', { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: await f.text() }));
      if (!d.success) throw new Error(d.error);
      await loadLatest();
    } catch (e: any) { setErr(`Upload fail: ${e.message}`); }
  };

  const sum = useMemo(() => summarize(rows), [rows]);
  const shown = useMemo(() => {
    const s = search.trim().toUpperCase();
    return rows.filter(r => !s || r.symbol.toUpperCase().includes(s) || (r.name || '').toUpperCase().includes(s))
      .sort((a, b) => {
        const av = a[sort.k] as any, bv = b[sort.k] as any;
        if (av === null || av === undefined) return 1;
        if (bv === null || bv === undefined) return -1;
        return (av > bv ? 1 : av < bv ? -1 : 0) * sort.dir;
      });
  }, [rows, search, sort]);
  const th = (k: keyof Row, label: string, align: 'left' | 'right' = 'left') => (
    <th onClick={() => setSort(s => ({ k, dir: s.k === k ? (s.dir === 1 ? -1 : 1) : -1 }))}
      style={{ textAlign: align, padding: '8px 10px', fontSize: 11, color: sort.k === k ? '#818cf8' : DIM, cursor: 'pointer', fontWeight: 600, whiteSpace: 'nowrap' }}>
      {label}{sort.k === k ? (sort.dir === -1 ? ' ↓' : ' ↑') : ''}
    </th>
  );

  const pct = prog.total ? Math.round((prog.i / prog.total) * 100) : 0;

  return (
    <div className="min-h-screen" style={{ background: BG, color: '#f1f5f9' }}>
      <header style={{ background: CARD, borderBottom: `1px solid ${BORDER}`, padding: '12px 24px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 36, height: 36, background: 'linear-gradient(135deg, #22c55e, #6366f1)', borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Newspaper size={18} color="white" /></div>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>News Sentiment <span style={{ color: '#818cf8', fontStyle: 'italic', fontWeight: 400 }}>FinBERT</span></div>
            <div style={{ fontSize: 11, color: DIM }}>Google News headlines · score = P(positive) − P(negative) · &gt; +0.2 bullish, &lt; −0.2 bearish</div>
          </div>
        </div>
        {model && (
          <div style={{ fontSize: 11, padding: '6px 10px', borderRadius: 8, border: `1px solid ${BORDER}`, color: model.loaded ? '#4ade80' : DIM, ...mono }}>
            {model.model} · {model.dtype} · {model.loaded ? 'loaded' : model.loading ? 'loading…' : 'not loaded (first use pe load hoga)'}
          </div>
        )}
      </header>

      <main style={{ maxWidth: 1200, margin: '0 auto', padding: '20px 16px' }}>
        {err && <div style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 8, fontSize: 12, background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.35)', color: '#fca5a5' }}>⚠ {err}</div>}

        {/* Single stock */}
        <Card title="🔎 Single stock (stock.py)">
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && analyze()} placeholder="Symbol (RELIANCE) ya naam (Reliance Industries)" style={{ ...input, flex: 1, minWidth: 240 }} />
            <select value={qDays} onChange={e => setQDays(Number(e.target.value))} style={input}>
              {[1, 3, 7, 14, 30].map(d => <option key={d} value={d}>Last {d} din</option>)}
            </select>
            <Btn onClick={analyze} disabled={stockBusy}>{stockBusy ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />} Analyze</Btn>
          </div>
          {stockBusy && <p style={{ fontSize: 11, color: DIM, marginTop: 8 }}>Pehli baar model download hota hai (~110 MB), 1-2 min lag sakte hain.</p>}
          {stock && (
            <div style={{ marginTop: 14 }}>
              {stock.note ? <p style={{ color: DIM, fontSize: 13 }}>{stock.note}</p> : (
                <>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 10, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: 15, fontWeight: 600 }}>{stock.name}</span>
                    <span style={{ fontSize: 12, color: DIM }}>{stock.headlines.length} headlines · {stock.days} din</span>
                    <span style={{ fontSize: 18, fontWeight: 700, color: scoreColor(stock.average), ...mono }}>{fmt(stock.average, 2)}</span>
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 6, color: scoreColor(stock.average), border: `1px solid ${scoreColor(stock.average)}` }}>{stock.mood}</span>
                  </div>
                  {stock.headlines.map((h, i) => (
                    <div key={i} style={{ display: 'flex', gap: 12, padding: '6px 0', borderTop: i ? `1px solid ${BORDER}` : 'none', fontSize: 13 }}>
                      <span style={{ width: 52, flexShrink: 0, color: scoreColor(h.score), fontWeight: 600, ...mono }}>{fmt(h.score, 2)}</span>
                      <span style={{ color: MUTED }}>{h.title}</span>
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </Card>

        {/* Scan */}
        <Card title="📰 Nifty 500 scan (nifty500_sentiment_gn.py)" right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select value={days} onChange={e => setDays(Number(e.target.value))} style={input} disabled={scanning}>
              {[1, 3, 7, 14, 30].map(d => <option key={d} value={d}>Last {d} din</option>)}
            </select>
            <label style={{ fontSize: 12, color: DIM, display: 'flex', gap: 4, alignItems: 'center' }}>
              <input type="checkbox" checked={resume} onChange={e => setResume(e.target.checked)} disabled={scanning} /> Jahan ruka wahan se
            </label>
            {scanning ? <Btn color={RED} onClick={stopScan}><Square size={13} /> Stop</Btn>
              : <Btn color="#14b8a6" dark onClick={startScan}><Play size={13} /> Run scan</Btn>}
          </div>
        }>
          {(scanning || prog.total > 0) && (
            <div style={{ marginBottom: 14 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: DIM, marginBottom: 6 }}>
                <span>{scanning ? <>Scanning <b style={{ color: MUTED }}>{prog.sym}</b></> : 'Scan ruka / pura'}</span>
                <span style={mono}>{prog.i}/{prog.total}</span>
              </div>
              <div style={{ height: 6, background: '#0d1018', borderRadius: 3 }}><div style={{ height: 6, width: `${pct}%`, background: '#14b8a6', borderRadius: 3, transition: 'width .3s' }} /></div>
              <p style={{ fontSize: 11, color: DIM, marginTop: 6 }}>Har stock ke beech 1 sec ka gap hai (Google News block na kare), isliye 500 stocks me ~15-25 min lagte hain. Page band karoge to scan ruk jayega; "Jahan ruka wahan se" se dobara chalao.</p>
            </div>
          )}
          {failed.length > 0 && !scanning && (
            <div style={{ marginBottom: 12, fontSize: 12, color: AMBER }}>⚠ {failed.length} stocks ki Google News request fail hui (baad me "Jahan ruka wahan se" se retry karo): <span style={{ color: MUTED, ...mono }}>{failed.join(', ')}</span></div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
            {[
              ['Stocks with news', sum.withNews, MUTED], ['Average score', fmt(sum.average), scoreColor(sum.average)],
              ['Bullish (> 0.2)', sum.bullish, GREEN], ['Bearish (< −0.2)', sum.bearish, RED], ['Neutral', sum.neutral, AMBER],
            ].map(([l, v, c]) => (
              <div key={l as string} style={{ background: '#0d1018', border: `1px solid ${BORDER}`, borderRadius: 10, padding: 12 }}>
                <div style={{ fontSize: 11, color: DIM }}>{l}</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: c as string, ...mono }}>{v as any}</div>
              </div>
            ))}
          </div>
          <p style={{ fontSize: 11, color: DIM, marginTop: 8 }}>{updatedAt ? `Saved result: ${new Date(updatedAt).toLocaleString('en-IN')}` : 'Abhi koi saved result nahi.'}</p>
        </Card>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 16 }}>
          {([['🔻 Sabse negative 10 (≥ 3 headlines)', sum.mostNegative], ['🔺 Sabse positive 10 (≥ 3 headlines)', sum.mostPositive]] as const).map(([t, list]) => (
            <Card key={t} title={t}>
              {list.length === 0 ? <p style={{ fontSize: 12, color: DIM }}>Data nahi hai.</p> : list.map(r => (
                <div key={r.symbol} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, padding: '4px 0' }}>
                  <span><b>{r.symbol}</b> <span style={{ color: DIM, fontSize: 11 }}>{r.headlines} news</span></span>
                  <span style={{ color: scoreColor(r.score), fontWeight: 600, ...mono }}>{fmt(r.score)}</span>
                </div>
              ))}
            </Card>
          ))}
        </div>

        <Card title={`Saare stocks (${shown.length})`} right={
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search symbol..." style={{ ...input, width: 160 }} />
            <Btn color="#1e2030" onClick={loadLatest} title="Reload"><RotateCcw size={13} /></Btn>
            <Btn color="#1e2030" onClick={() => fileRef.current?.click()} title="Python script wali CSV yahan dekho"><Upload size={13} /> Upload CSV</Btn>
            <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: 'none' }} onChange={e => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
            <a href="/api/sentiment/download" download style={{ textDecoration: 'none' }}><Btn color="#1e2030"><Download size={13} /> CSV</Btn></a>
          </div>
        }>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead><tr style={{ borderBottom: `1px solid ${BORDER}` }}>{th('symbol', 'Symbol')}{th('name', 'Name')}{th('headlines', 'Headlines', 'right')}{th('score', 'Score', 'right')}<th style={{ padding: '8px 10px', fontSize: 11, color: DIM, textAlign: 'right' }}>Mood</th></tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.symbol} style={{ borderBottom: `1px solid #1a1d2a` }}>
                    <td style={{ padding: '6px 10px', fontWeight: 600 }}>{r.symbol}</td>
                    <td style={{ padding: '6px 10px', color: DIM }}>{r.name}</td>
                    <td style={{ padding: '6px 10px', textAlign: 'right', ...mono }}>{r.headlines}</td>
                    <td style={{ padding: '6px 10px', textAlign: 'right', color: scoreColor(r.score), fontWeight: 600, ...mono }}>{fmt(r.score)}</td>
                    <td style={{ padding: '6px 10px', textAlign: 'right', fontSize: 11, color: scoreColor(r.score) }}>{moodOf(r.score)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <p style={{ fontSize: 11, color: '#334155', textAlign: 'center' }}>Headline sentiment sirf ek signal hai. Educational use only.</p>
      </main>
    </div>
  );
}
