// ERP module host: NSE Screener — ConnorsRSI, Weekly Rounding Bottom, CRSI Min Ever.
// Copied from nse-connorsrsi-screener/src/App.tsx. Changes: BB+CRSI / Darvas / Fibonacci tabs removed,
// the active tab is now driven by the ERP sidebar (activeTab / onTabChange props). Scan logic unchanged.
import React, { useState, useEffect, useRef } from 'react';
import { Header } from './components/Header';
import { StatsBar } from './components/StatsBar';
import { ProgressBar } from './components/ProgressBar';
import { StockTable } from './components/StockTable';
// === ROUNDING + CRSI-LOW MODULES [2026-11-18] ===
import { RoundingTable } from './components/RoundingTable';
import { CrsiLowTable } from './components/CrsiLowTable';
import { useSseScan } from './hooks/useSseScan';
import { StrategyInfoModal } from './components/StrategyInfoModal';
import { SettingsModal } from './components/SettingsModal';
import { StockResult, RoundingResult, CrsiLowResult, ScanProgress, ScanStats, FilterMode } from './types';
import { Play, Square, RotateCcw, Zap, Filter } from 'lucide-react';

export type ScreenerTab = 'crsi' | 'rounding' | 'crsilow';

export default function ScreenerModule({ activeTab, onTabChange }: { activeTab: ScreenerTab; onTabChange: (t: ScreenerTab) => void }) {
  const [allResults, setAllResults]   = useState<StockResult[]>([]);
  const [isScanning, setIsScanning]   = useState<boolean>(false);
  const [progress, setProgress]       = useState<ScanProgress>({ scanned: 0, total: 500, currentSymbol: '' });
  const [filterMode, setFilterMode]   = useState<FilterMode>('strict');
  const [stats, setStats]             = useState<ScanStats>({
    universe: 500, scanned: 0, gatePassed: 0, liveSignalCount: 0,
  });
  const [viewMode, setViewMode]           = useState<'live' | 'all'>('all');
  const [customSymbols, setCustomSymbols] = useState<string>('');
  // === POSITION-SIZING FEATURE START [2026-08-18] ===
  const [capital, setCapital] = useState<number>(100000);
  const [riskPct, setRiskPct] = useState<number>(0.005);
  // === POSITION-SIZING FEATURE END [2026-08-18] ===
  const [isStrategyModalOpen, setIsStrategyModalOpen] = useState(false);
  const setActiveTab = onTabChange;
  const [failedBy, setFailedBy] = useState<Record<string, string[]>>({});
  const [crsiReason, setCrsiReason] = useState<string | null>(null);
  const rounding = useSseScan<RoundingResult>('/api/scan-rounding', 500);
  const crsiLow  = useSseScan<CrsiLowResult>('/api/scan-crsi-low', 500);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const eventSourceRef = useRef<EventSource | null>(null);

  const PRESETS: Record<FilterMode, { crsi: number; adx: number }> = {
    strict:  { crsi: 10, adx: 29 },
    lenient: { crsi: 15, adx: 20 },
  };

  useEffect(() => {
    fetch('/api/stocks-count').then(r => r.json()).then(d => {
      if (d?.count) {
        setStats(prev => ({ ...prev, universe: d.count }));
        setProgress(prev => ({ ...prev, total: d.count }));
      }
    }).catch(() => {});
  }, []);

  const stopScan = () => {
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    setIsScanning(false);
  };

  const startScan = (mode?: FilterMode) => {
    if (isScanning) return;
    const activeMode = mode || filterMode;
    const preset = PRESETS[activeMode];
    setAllResults([]);
    setIsScanning(true);
    setProgress({ scanned: 0, total: stats.universe || 500, currentSymbol: '' });
    setStats(prev => ({ ...prev, scanned: 0, gatePassed: 0, liveSignalCount: 0 }));

    let query = `?crsiLimit=${preset.crsi}&adxMin=${preset.adx}&mode=${activeMode}`;
    if (customSymbols.trim()) query += `&symbols=${encodeURIComponent(customSymbols.trim())}`;
    // === POSITION-SIZING FEATURE START [2026-08-18] ===
    query += `&capital=${capital}&riskPct=${riskPct}`;
    // === POSITION-SIZING FEATURE END [2026-08-18] ===

    const es = new EventSource(`/api/scan${query}`);
    eventSourceRef.current = es;
    let gateCount = 0, liveCount = 0;

    es.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'start') {
          setProgress(prev => ({ ...prev, total: msg.total }));
          setStats(prev => ({ ...prev, universe: msg.total }));
        } else if (msg.type === 'progress') {
          setProgress(prev => ({ ...prev, scanned: msg.i, total: msg.total, currentSymbol: msg.sym }));
          setStats(prev => ({ ...prev, scanned: msg.i }));
        } else if (msg.type === 'result') {
          gateCount++;
          if (msg.isLive) liveCount++;
          setStats(prev => ({ ...prev, gatePassed: gateCount, liveSignalCount: liveCount }));
          setAllResults(prev => [...prev, msg]);
        } else if (msg.type === 'done') {
          setFailedBy(p => ({ ...p, crsi: Array.isArray(msg.failed) ? msg.failed : [] }));
          setCrsiReason(msg.reason ?? null);
          setIsScanning(false);
          es.close();
          eventSourceRef.current = null;
          setStats(prev => ({
            ...prev,
            lastRunTime: new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
          }));
        }
      } catch (err) { console.error('SSE error', err); }
    };
    es.onerror = () => { setIsScanning(false); eventSourceRef.current?.close(); eventSourceRef.current = null; };
  };

  const clearAll = () => {
    stopScan();
    setAllResults([]);
    setProgress({ scanned: 0, total: stats.universe, currentSymbol: '' });
    setStats(prev => ({ ...prev, scanned: 0, gatePassed: 0, liveSignalCount: 0, lastRunTime: undefined }));
  };

  const symQuery = () => customSymbols.trim() ? `?symbols=${encodeURIComponent(customSymbols.trim())}` : '';
  const isNew = activeTab === 'rounding' || activeTab === 'crsilow';
  const cur = activeTab === 'rounding' ? rounding : crsiLow;

  const switchMode = (mode: FilterMode) => {
    setFilterMode(mode);
    if (isScanning) { stopScan(); clearAll(); }
  };

  return (
    <div className="min-h-screen flex flex-col" style={{ background: '#0f1117', color: '#f1f5f9' }}>
      <Header
        onOpenStrategy={() => setIsStrategyModalOpen(true)}
        onOpenSettings={() => setIsSettingsModalOpen(true)}
        filterMode={filterMode}
      />
      <StatsBar stats={stats} filterMode={filterMode} />

      <main className="flex-1 max-w-7xl w-full mx-auto py-6 px-4 md:px-8">
        {/* Control Card */}
        <div className="mb-5 rounded-xl overflow-hidden" style={{ background: '#161b27', border: '0.5px solid #2a2d3a' }}>
          <div className="p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4" style={{ borderBottom: '0.5px solid #2a2d3a' }}>
            <div>
              <h2 className="text-base font-semibold" style={{ color: '#f1f5f9' }}>Quantitative NSE Equity Screener</h2>
              <p className="text-xs mt-0.5" style={{ color: '#94a3b8' }}>ConnorsRSI(3,2,100) · ADX(14) · EMA(200) · Nifty 500 · Gate Filter Engine</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isNew ? (
                cur.isScanning ? (
                  <button onClick={cur.stop}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all"
                    style={{ background: '#ef4444', color: 'white', border: 'none' }}>
                    <Square className="w-3.5 h-3.5 fill-white" /> Stop
                  </button>
                ) : (
                  <button onClick={() => cur.start(symQuery(), stats.universe || 500)}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all"
                    style={{ background: '#14b8a6', color: '#000', border: 'none' }}>
                    <Play className="w-3.5 h-3.5 fill-black" /> Run scan
                  </button>
                )
              ) : (
                isScanning ? (
                  <button onClick={stopScan}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all"
                    style={{ background: '#ef4444', color: 'white', border: 'none' }}>
                    <Square className="w-3.5 h-3.5 fill-white" /> Stop
                  </button>
                ) : (
                  <button onClick={() => startScan()}
                    className="flex items-center gap-2 px-5 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all"
                    style={{ background: '#6366f1', color: 'white', border: 'none' }}>
                    <Play className="w-3.5 h-3.5 fill-white" /> Run scan
                  </button>
                )
              )}
              <button onClick={isNew ? () => cur.clear(stats.universe || 500) : clearAll}
                className="flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer transition-all"
                style={{ background: 'transparent', color: '#64748b', border: '0.5px solid #2a2d3a' }}>
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear</span>
              </button>
            </div>
          </div>

          {/* Filter mode buttons — only relevant to the ConnorsRSI module */}
          {!isNew && (
          <div className="p-4 flex flex-col sm:flex-row gap-3">
            <button onClick={() => switchMode('strict')}
              className="flex-1 p-4 rounded-lg text-left cursor-pointer transition-all"
              style={{
                background: filterMode === 'strict' ? '#6366f1' : 'rgba(99,102,241,0.05)',
                border: filterMode === 'strict' ? '0.5px solid #6366f1' : '0.5px solid #2a2d3a',
              }}>
              <div className="flex items-center gap-2 mb-1.5">
                <Zap className="w-4 h-4" style={{ color: filterMode === 'strict' ? 'white' : '#6366f1' }} />
                <span className="text-sm font-semibold" style={{ color: filterMode === 'strict' ? 'white' : '#818cf8' }}>Strict filter</span>
                {filterMode === 'strict' && <span className="ml-auto text-[10px] px-2 py-0.5 rounded font-bold" style={{ background: 'rgba(255,255,255,0.2)', color: 'white' }}>Active</span>}
              </div>
              <p className="text-[11px] font-mono" style={{ color: filterMode === 'strict' ? 'rgba(255,255,255,0.9)' : '#94a3b8' }}>
                CRSI &lt; 10 · ADX ≥ 29 · PF ≥ 2.0
              </p>
              <p className="text-[11px] mt-1" style={{ color: filterMode === 'strict' ? 'rgba(255,255,255,0.7)' : '#64748b' }}>
                Fewer, higher-quality setups
              </p>
            </button>

            <button onClick={() => switchMode('lenient')}
              className="flex-1 p-4 rounded-lg text-left cursor-pointer transition-all"
              style={{
                background: filterMode === 'lenient' ? '#6366f1' : 'rgba(99,102,241,0.05)',
                border: filterMode === 'lenient' ? '0.5px solid #6366f1' : '0.5px solid #2a2d3a',
              }}>
              <div className="flex items-center gap-2 mb-1.5">
                <Filter className="w-4 h-4" style={{ color: filterMode === 'lenient' ? 'white' : '#6366f1' }} />
                <span className="text-sm font-semibold" style={{ color: filterMode === 'lenient' ? 'white' : '#818cf8' }}>Lenient filter</span>
                {filterMode === 'lenient' && <span className="ml-auto text-[10px] px-2 py-0.5 rounded font-bold" style={{ background: 'rgba(255,255,255,0.2)', color: 'white' }}>Active</span>}
              </div>
              <p className="text-[11px] font-mono" style={{ color: filterMode === 'lenient' ? 'rgba(255,255,255,0.9)' : '#94a3b8' }}>
                CRSI &lt; 15 · ADX &gt; 20 · PF ≥ 1.5
              </p>
              <p className="text-[11px] mt-1" style={{ color: filterMode === 'lenient' ? 'rgba(255,255,255,0.7)' : '#64748b' }}>
                More stocks, broader opportunity
              </p>
            </button>
          </div>
          )}
        </div>

        <ProgressBar progress={isNew ? cur.progress : progress} isScanning={isNew ? cur.isScanning : isScanning} />

        {/* === FAILED-COUNT BANNER [2026-11-18] === */}
        {(() => {
          const f = activeTab === 'rounding' ? rounding.failed : activeTab === 'crsilow' ? crsiLow.failed
            : (failedBy[activeTab] ?? []);
          const total = isNew ? cur.progress.total : progress.total;
          const reason = isNew ? cur.reason : crsiReason;
          const scanning = isNew ? cur.isScanning : isScanning;
          if (scanning || f.length === 0) return null;
          return (
            <div style={{ margin: '8px 0', padding: '8px 12px', borderRadius: 8, fontSize: 12, background: 'rgba(245,158,11,0.1)', border: '1px solid rgba(245,158,11,0.35)', color: '#f59e0b' }}>
              ⚠ {total} me se {f.length} stocks ka data nahi aaya (Yahoo error / rate-limit / 220 se kam candles) — ye scan me count nahi hue: <span style={{ color: '#cbd5e1', fontFamily: 'JetBrains Mono, monospace' }}>{f.join(', ')}</span>
              {reason && <div style={{ marginTop: 6, fontWeight: 600 }}>Wajah: {reason}</div>}
            </div>
          );
        })()}

        {/* Module Tabs (same as the ERP sidebar items) */}
        <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid #2a2d3a', marginBottom: 0 }}>
          <button
            onClick={() => setActiveTab('crsi')}
            style={{
              padding: '10px 20px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
              background: activeTab === 'crsi' ? '#161b27' : 'transparent',
              border: 'none',
              borderBottom: activeTab === 'crsi' ? '2px solid #6366f1' : '2px solid transparent',
              color: activeTab === 'crsi' ? '#f1f5f9' : '#64748b',
              borderRadius: '8px 8px 0 0',
              transition: 'all 0.15s',
            }}>
            📊 ConnorsRSI
            <span style={{ marginLeft: 6, background: activeTab === 'crsi' ? 'rgba(99,102,241,0.2)' : '#1e2030', borderRadius: 10, padding: '1px 7px', fontSize: 11, color: activeTab === 'crsi' ? '#818cf8' : '#475569' }}>
              {allResults.length}
            </span>
          </button>
          {([['rounding', '🥣 Weekly Rounding', rounding.results.length], ['crsilow', '📉 CRSI Min Ever', crsiLow.results.length]] as const).map(([id, label, n]) => (
            <button key={id} onClick={() => setActiveTab(id)}
              style={{
                padding: '10px 20px', fontSize: 13, fontWeight: 600, cursor: 'pointer',
                background: activeTab === id ? '#161b27' : 'transparent', border: 'none',
                borderBottom: activeTab === id ? '2px solid #14b8a6' : '2px solid transparent',
                color: activeTab === id ? '#f1f5f9' : '#64748b', borderRadius: '8px 8px 0 0', transition: 'all 0.15s',
              }}>
              {label}
              <span style={{ marginLeft: 6, background: activeTab === id ? 'rgba(20,184,166,0.2)' : '#1e2030', borderRadius: 10, padding: '1px 7px', fontSize: 11, color: activeTab === id ? '#14b8a6' : '#475569' }}>{n}</span>
            </button>
          ))}
        </div>

        {activeTab === 'crsi' ? (
          <StockTable
            results={allResults}
            viewMode={viewMode}
            onViewChange={setViewMode}
            isScanning={isScanning}
            crsiLimit={PRESETS[filterMode].crsi}
          />
        ) : activeTab === 'rounding' ? (
          <RoundingTable results={rounding.results} isScanning={rounding.isScanning} />
        ) : (
          <CrsiLowTable results={crsiLow.results} isScanning={crsiLow.isScanning} />
        )}
      </main>

      <footer className="py-4 px-6 text-center text-[11px]" style={{ color: '#1e2234', borderTop: '0.5px solid #161b27' }}>
        NSE ConnorsRSI Quantitative Engine · Nifty 500 · Yahoo Finance · Educational use only
      </footer>

      <StrategyInfoModal isOpen={isStrategyModalOpen} onClose={() => setIsStrategyModalOpen(false)} />
      <SettingsModal isOpen={isSettingsModalOpen} onClose={() => setIsSettingsModalOpen(false)} customSymbols={customSymbols} setCustomSymbols={setCustomSymbols}
        capital={capital} setCapital={setCapital} riskPct={riskPct} setRiskPct={setRiskPct} />
    </div>
  );
}
