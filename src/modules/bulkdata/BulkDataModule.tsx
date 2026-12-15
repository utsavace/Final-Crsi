import { useState, useEffect, useRef, useMemo } from "react";
import { 
  Download, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle, 
  FileSpreadsheet, 
  Clock, 
  Info, 
  Search, 
  Database, 
  Terminal, 
  Play, 
  Square,
  TrendingUp,
  Sliders,
  ChevronDown,
  Globe,
  Coins
} from "lucide-react";

// Types
interface Asset {
  sym: string;
  name: string;
  cat: "Forex" | "Comm" | "Crypto" | "Stock" | "Index";
}

interface IndianStock {
  sym: string;
  name: string;
  sector: string;
}

interface DatasetInfo {
  filename: string;
  label: string;
  exists: boolean;
  sizeMB: string;
}

interface GlobalJob {
  running: boolean;
  done: boolean;
  failed: boolean;
  startedAt: string | null;
  logs: string[];
}

interface IndiaJob {
  running: boolean;
  interval: "5m" | "1h" | "1d" | "1wk" | "1mo" | null;
  done: number;
  failed: number;
  total: number;
  currentSymbol: string;
  startedAt: number | null;
  lastError: string | null;
}

interface IndiaFile {
  interval: "5m" | "1h" | "1d" | "1wk" | "1mo";
  filename: string;
  label: string;
  exists: boolean;
  sizeMB: string;
}

// ---------- Blob Download Helpers ----------
// AI Studio / Cloud Run previews block plain <a href download> navigation
// in the sandboxed iframe and cap buffered responses. So we fetch the file
// ourselves, assemble a Blob, and trigger download from an object URL — works everywhere.
function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

async function fetchAsBlobDownload(
  url: string,
  filename: string,
  onProgress?: (receivedMB: number, totalMB: number | null) => void
) {
  const res = await fetch(url, { headers: { Accept: "text/csv" } });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const j = await res.json();
      msg = j.error || msg;
    } catch {}
    throw new Error(msg);
  }

  const totalHeader = res.headers.get("x-uncompressed-size");
  const totalMB = totalHeader ? parseInt(totalHeader, 10) / (1024 * 1024) : null;

  const reader = res.body?.getReader();
  if (!reader) {
    triggerBlobDownload(await res.blob(), filename);
    return;
  }

  const chunks: BlobPart[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      onProgress?.(received / (1024 * 1024), totalMB);
    }
  }
  
  // Choose correct content type
  const type = filename.endsWith(".gz") ? "application/gzip" : "text/csv;charset=utf-8";
  triggerBlobDownload(new Blob(chunks, { type }), filename);
}

// ERP: safe JSON reader — an empty / HTML reply (server restarting, out of memory, proxy timeout)
// now shows a clear message instead of "Unexpected end of JSON input".
async function readJson(res: Response): Promise<any> {
  const text = await res.text();
  if (!text.trim()) throw new Error(`Server ne khaali jawab diya (HTTP ${res.status}). Server restart / crash ho raha hai ya timeout hua — Render logs dekho.`);
  try { return JSON.parse(text); }
  catch { throw new Error(`Server ne JSON ki jagah kuch aur bheja (HTTP ${res.status}): ${text.slice(0, 120)}`); }
}

export default function App() {
  // --- STATE ---
  // Global Market Exporter
  const [globalAssets, setGlobalAssets] = useState<Asset[]>([]);
  const [globalDatasets, setGlobalDatasets] = useState<DatasetInfo[]>([]);
  const [globalJob, setGlobalJob] = useState<GlobalJob>({
    running: false,
    done: false,
    failed: false,
    startedAt: null,
    logs: [],
  });
  
  // Selected single global asset downloader
  const [selectedGlobalSym, setSelectedGlobalSym] = useState("EURUSD=X");
  const [selectedGlobalInterval, setSelectedGlobalInterval] = useState<"15m" | "1h" | "4h" | "1d">("1d");
  const [singleGlobalDownloading, setSingleGlobalDownloading] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");

  // Indian Market (NIFTY 500) Exporter
  const [indianStocks, setIndianStocks] = useState<IndianStock[]>([]);
  const [indianFiles, setIndianFiles] = useState<IndiaFile[]>([]);
  const [indianJob, setIndianJob] = useState<IndiaJob | null>(null);
  const [indianUniverse, setIndianUniverse] = useState<"nifty50" | "nifty500" | "niftybank">("nifty500");
  
  // Selected single Indian stock downloader
  const [selectedIndiaSym, setSelectedIndiaSym] = useState("RELIANCE");
  const [selectedIndiaInterval, setSelectedIndiaInterval] = useState<"5m" | "1h" | "1d" | "1wk" | "1mo">("1d");
  const [singleIndiaDownloading, setSingleIndiaDownloading] = useState(false);
  const [indiaSearch, setIndiaSearch] = useState("");

  // General App State
  const [loadingAssets, setLoadingAssets] = useState(true);
  const [loadingIndiaStocks, setLoadingIndiaStocks] = useState(true);
  const [refreshKey, setRefreshKey] = useState(0);
  const [activePanel, setActivePanel] = useState<"global" | "india">("global");

  // Global Downloading states
  const [downloadingFile, setDownloadingFile] = useState<string | null>(null);
  const [dlProgress, setDlProgress] = useState<{ mb: number; totalMB: number | null }>({ mb: 0, totalMB: null });
  const [dlError, setDlError] = useState<string | null>(null);

  // Terminal scroll reference
  const terminalEndRef = useRef<HTMLDivElement | null>(null);

  // --- INITIAL DATA FETCH ---
  useEffect(() => {
    async function fetchGlobalAssets() {
      try {
        setLoadingAssets(true);
        const res = await fetch("/api/assets");
        const data = await readJson(res);
        setGlobalAssets(data);
        if (data.length > 0) {
          setSelectedGlobalSym(data[0].sym);
        }
      } catch (err) {
        console.error("Failed to load global assets:", err);
      } finally {
        setLoadingAssets(false);
      }
    }

    async function fetchIndianStocksUniverse() {
      try {
        setLoadingIndiaStocks(true);
        const res = await fetch("/api/india/stocks");
        const data = await readJson(res);
        if (data.success) {
          setIndianStocks(data.stocks);
          if (data.stocks.length > 0) {
            setSelectedIndiaSym(data.stocks[0].sym);
          }
        }
      } catch (err) {
        console.error("Failed to load Indian stocks:", err);
      } finally {
        setLoadingIndiaStocks(false);
      }
    }

    fetchGlobalAssets();
    fetchIndianStocksUniverse();
  }, []);

  // --- STATUS POLLING (GLOBAL DATASETS & BACKGROUND JOBS) ---
  const pollStatus = async () => {
    try {
      // 1) Poll Global Datasets status
      const resDatasets = await fetch("/api/datasets");
      if (resDatasets.ok) {
        const data = await readJson(resDatasets);
        if (data.success) {
          setGlobalDatasets(data.datasets);
        }
      }

      // 2) Poll Global Background Job status
      const resGlobalJob = await fetch("/api/global-status");
      if (resGlobalJob.ok) {
        const data = await readJson(resGlobalJob);
        if (data.success) {
          setGlobalJob(data.job);
        }
      }

      // 3) Poll Indian Market Background Job & Files status
      const resIndia = await fetch("/api/india/status");
      if (resIndia.ok) {
        const data = await readJson(resIndia);
        if (data.success) {
          setIndianJob(data.job);
          setIndianFiles(data.files);
        }
      }
    } catch (err) {
      console.error("Error polling statuses:", err);
    }
  };

  useEffect(() => {
    pollStatus();
    // Poll fast (every 2.5 seconds) to ensure real-time terminal progress and job status tracking
    const interval = setInterval(pollStatus, 2500);
    return () => clearInterval(interval);
  }, [refreshKey]);

  // Scroll terminal logs to bottom when updated
  useEffect(() => {
    if (terminalEndRef.current) {
      terminalEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [globalJob.logs.length]);

  // --- ACTIONS ---
  // Start Global Exporter
  const handleStartGlobalExporter = async () => {
    try {
      setDlError(null);
      const res = await fetch("/api/generate-global", { method: "POST" });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to start downloader");
      setRefreshKey(k => k + 1);
    } catch (err: any) {
      setDlError(`Global Downloader fail hua: ${err.message}`);
    }
  };

  // Start Indian Exporter
  const handleStartIndianExporter = async (interval: "5m" | "1h" | "1d" | "1wk" | "1mo", universe: "nifty50" | "nifty500" | "niftybank") => {
    try {
      setDlError(null);
      const res = await fetch(`/api/india/generate?interval=${interval}&universe=${universe}`, { method: "POST" });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to start Indian exporter");
      setRefreshKey(k => k + 1);
    } catch (err: any) {
      setDlError(`Indian Market Downloader fail hua: ${err.message}`);
    }
  };

  // Cancel Indian Exporter
  const handleCancelIndianExporter = async () => {
    try {
      setDlError(null);
      const res = await fetch("/api/india/cancel", { method: "POST" });
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to cancel");
      setRefreshKey(k => k + 1);
    } catch (err: any) {
      setDlError(`Indian Market Downloader Cancel fail hua: ${err.message}`);
    }
  };

  // Download Global pre-compiled preset
  const handleDownloadGlobalPreset = async (dataset: DatasetInfo, compressed = false) => {
    if (downloadingFile) return;
    setDlError(null);
    const targetFilename = compressed ? `${dataset.filename}.gz` : dataset.filename;
    setDownloadingFile(targetFilename);
    setDlProgress({ mb: 0, totalMB: null });
    try {
      const endpoint = compressed 
        ? `/api/download-preset-gz/${dataset.filename}` 
        : `/api/download-preset/${dataset.filename}`;
      await fetchAsBlobDownload(
        endpoint,
        targetFilename,
        (mb, totalMB) => setDlProgress({ mb, totalMB })
      );
    } catch (err: any) {
      setDlError(`Download failed: ${err.message}. Try compressed ".GZ" download as it is much smaller and safer.`);
    } finally {
      setDownloadingFile(null);
    }
  };

  // Download Indian pre-compiled CSV
  const handleDownloadIndianPreset = async (f: IndiaFile, compressed = false) => {
    if (downloadingFile) return;
    setDlError(null);
    const targetFilename = compressed ? `${f.filename}.gz` : f.filename;
    setDownloadingFile(targetFilename);
    setDlProgress({ mb: 0, totalMB: null });
    try {
      const endpoint = compressed 
        ? `/api/india/download-gz/${f.filename}` 
        : `/api/india/download/${f.filename}`;
      await fetchAsBlobDownload(endpoint, targetFilename, (mb, totalMB) => 
        setDlProgress({ mb, totalMB })
      );
    } catch (err: any) {
      setDlError(`Download failed: ${err.message}. Try compressed ".GZ" download as it is much smaller and safer.`);
    } finally {
      setDownloadingFile(null);
    }
  };

  // Download Single Global Asset CSV On-The-Fly
  const handleDownloadSingleGlobal = async () => {
    if (singleGlobalDownloading) return;
    setSingleGlobalDownloading(true);
    setDlError(null);
    try {
      const asset = globalAssets.find(a => a.sym === selectedGlobalSym);
      const labelName = asset ? asset.name.replace(/[\/ ]/g, "_") : selectedGlobalSym;
      
      const res = await fetch(`/api/chart?symbol=${encodeURIComponent(selectedGlobalSym)}&interval=${selectedGlobalInterval}`);
      const data = await readJson(res);
      if (!res.ok) throw new Error(data.error || "Failed to fetch stock candles");
      
      const candles = data.candles || [];
      if (candles.length === 0) {
        throw new Error("Yahoo returned zero historical rows for this asset.");
      }

      // Convert candles to CSV
      const rows = ["Symbol,Name,Interval,Date,Open,High,Low,Close,Volume"];
      for (const c of candles) {
        rows.push(`${selectedGlobalSym},"${asset?.name || ""}",${selectedGlobalInterval},${c.date},${c.open},${c.high},${c.low},${c.close},${c.volume}`);
      }

      const csvContent = rows.join("\n");
      const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8" });
      triggerBlobDownload(blob, `${labelName}_${selectedGlobalInterval}.csv`);
    } catch (err: any) {
      setDlError(`Single Global Download failed: ${err.message}`);
    } finally {
      setSingleGlobalDownloading(false);
    }
  };

  // Download Single Indian Stock CSV On-The-Fly
  const handleDownloadSingleIndia = async () => {
    if (singleIndiaDownloading) return;
    setSingleIndiaDownloading(true);
    setDlError(null);
    try {
      const url = `/api/india/stock-csv?symbol=${encodeURIComponent(selectedIndiaSym)}&interval=${selectedIndiaInterval}`;
      await fetchAsBlobDownload(url, `${selectedIndiaSym}_${selectedIndiaInterval}.csv`);
    } catch (err: any) {
      setDlError(`Single Stock Download failed: ${err.message}`);
    } finally {
      setSingleIndiaDownloading(false);
    }
  };

  // --- SEARCH FILTERS ---
  const filteredGlobalAssets = useMemo(() => {
    if (!globalSearch) return globalAssets.slice(0, 8);
    const s = globalSearch.toLowerCase();
    return globalAssets.filter(
      a => a.sym.toLowerCase().includes(s) || a.name.toLowerCase().includes(s)
    ).slice(0, 15);
  }, [globalAssets, globalSearch]);

  const filteredIndianStocks = useMemo(() => {
    if (!indiaSearch) return indianStocks.slice(0, 8);
    const s = indiaSearch.toLowerCase();
    return indianStocks.filter(
      st => st.sym.toLowerCase().includes(s) || st.name.toLowerCase().includes(s)
    ).slice(0, 15);
  }, [indianStocks, indiaSearch]);

  // Calculate India progress ETA
  const indiaETA = useMemo(() => {
    if (!indianJob || !indianJob.running || !indianJob.startedAt || indianJob.done === 0) return null;
    const elapsed = Date.now() - indianJob.startedAt;
    const msPerSymbol = elapsed / indianJob.done;
    const remaining = indianJob.total - indianJob.done;
    const etaMs = remaining * msPerSymbol;
    const secs = Math.ceil(etaMs / 1000);
    if (secs < 60) return `${secs} seconds remaining`;
    return `${Math.floor(secs / 60)}m ${secs % 60}s remaining`;
  }, [indianJob]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans">
      {/* Upper Navigation / Ribbon */}
      <header className="border-b border-slate-900 bg-slate-900/60 backdrop-blur-md px-6 py-4 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="bg-gradient-to-tr from-indigo-600 to-violet-500 p-2.5 rounded-xl shadow-lg shadow-indigo-950/40 border border-indigo-400/20">
              <Database className="h-5.5 w-5.5 text-white animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-black tracking-wider text-white uppercase font-sans">QUANT DATA HUB</h1>
                <span className="bg-indigo-500/15 text-indigo-400 border border-indigo-500/30 px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest font-mono">
                  BULK EXPORTER v2.4
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-400 font-mono tracking-wide">
                Institutional Bulk CSV Exporter Workbench — High-fidelity historical data generator
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 bg-slate-950/60 p-1.5 rounded-xl border border-slate-900/80">
                        <button
              onClick={() => setActivePanel("global")}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${activePanel === "global" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/40"}`}
            >
              <Globe className="h-3.5 w-3.5" />
              Global Market (165 Assets)
            </button>
            <button
              onClick={() => setActivePanel("india")}
              className={`px-4 py-2 rounded-lg text-xs font-bold uppercase tracking-wider transition-all cursor-pointer flex items-center gap-2 ${activePanel === "india" ? "bg-indigo-600 text-white shadow" : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/40"}`}
            >
              <Coins className="h-3.5 w-3.5" />
              Indian Market (NIFTY 500)
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto p-4 md:p-6 space-y-6">
        
        {/* Live Downloading Global Modal/Overlay Banner */}
        {downloadingFile && (
          <div className="bg-indigo-900/50 border border-indigo-500/30 text-indigo-100 rounded-2xl p-4 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xl shadow-black/40 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="bg-indigo-600 text-white p-2.5 rounded-xl">
                <RefreshCw className="h-5 w-5 animate-spin" />
              </div>
              <div>
                <p className="text-xs font-bold text-white font-mono">DOWNLOADING DATASET STREAM...</p>
                <p className="text-[10px] text-indigo-300 font-mono mt-1">
                  Compressing and transferring {downloadingFile} — {dlProgress.mb.toFixed(1)} MB {dlProgress.totalMB ? `/ ${dlProgress.totalMB.toFixed(1)} MB` : ""}
                </p>
              </div>
            </div>
            <div className="text-[10px] uppercase font-bold tracking-widest text-indigo-400 font-mono">
              Please do not close this window
            </div>
          </div>
        )}

        {dlError && (
          <div className="bg-rose-950/50 border border-rose-500/30 text-rose-200 p-4 rounded-2xl flex items-start gap-3 shadow-xl">
            <AlertTriangle className="h-5 w-5 text-rose-500 flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider">Error Occurred</p>
              <p className="text-[11px] font-mono leading-relaxed">{dlError}</p>
            </div>
          </div>
        )}

        {activePanel === "global" ? (
          /* ==================== GLOBAL MARKETS PANEL ==================== */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="border border-slate-900 bg-slate-900/40 rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-xs font-black text-white uppercase tracking-widest">Global Presets</h3>
                  </div>
                  <button onClick={() => setRefreshKey(k => k + 1)} className="text-[10px] font-black text-indigo-400 hover:text-indigo-300 flex gap-1 items-center">
                    <RefreshCw className="h-3 w-3" /> Reload Status
                  </button>
                </div>
                <div className="space-y-3">
                  {globalDatasets.length === 0 ? (
                     <div className="py-8 text-center text-xs text-slate-500 font-mono animate-pulse">Loading global datasets status...</div>
                  ) : (
                    globalDatasets.map(f => (
                      <div key={f.filename} className="border border-slate-900/80 bg-slate-950/40 p-4 rounded-xl flex justify-between items-center gap-4">
                        <div>
                          <span className="text-xs font-bold text-white block">{f.label}</span>
                          <span className="text-[10px] font-mono text-slate-500">{f.filename}</span>
                        </div>
                        {f.exists ? (
                          <div className="flex gap-2 shrink-0">
                             <button onClick={() => handleDownloadGlobalPreset(f, false)} className="text-[10px] bg-indigo-600/30 hover:bg-indigo-600/60 border border-indigo-500/30 px-3 py-1 rounded text-indigo-300 font-bold transition-all">CSV</button>
                             <button onClick={() => handleDownloadGlobalPreset(f, true)} className="text-[10px] bg-emerald-600/30 hover:bg-emerald-600/60 border border-emerald-500/30 px-3 py-1 rounded text-emerald-300 font-bold transition-all">GZ</button>
                          </div>
                        ) : (
                          <span className="text-[9px] bg-amber-500/10 text-amber-500 border border-amber-500/20 px-2 py-0.5 rounded font-black tracking-widest uppercase">Not Compiled</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border border-slate-900 bg-slate-900/40 rounded-2xl p-6">
                <h3 className="text-xs font-black text-white uppercase tracking-widest mb-4">Global Compiler Engine</h3>
                {globalJob.running ? (
                  <div className="bg-slate-950 border border-indigo-500/20 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                        <p className="text-emerald-400 text-[10px] font-black uppercase tracking-wider">GENERATING GLOBAL DATASET</p>
                    </div>
                    <p className="text-xs text-slate-300 font-mono">{globalJob.done} / {globalJob.total} assets completed</p>
                  </div>
                ) : (
                  <button onClick={handleStartGlobalExporter} className="w-full bg-slate-900 hover:bg-indigo-600/20 border border-slate-800 hover:border-indigo-500/40 text-white px-4 py-3 rounded-xl font-bold text-xs transition-all tracking-wide">
                    START FULL GLOBAL EXPORT
                  </button>
                )}
              </div>
            </div>

            <div className="lg:col-span-5 space-y-6">
              <div className="border border-slate-900 bg-slate-900/40 rounded-2xl p-6">
                <h3 className="text-xs font-black text-white uppercase tracking-widest mb-4">Single Asset Exporter</h3>
                <div className="space-y-4">
                  <div>
                    <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">1. Filter Asset</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                      <input type="text" placeholder="Search asset..." value={globalSearch} onChange={e => setGlobalSearch(e.target.value)} className="w-full bg-slate-950 border border-slate-900 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder-slate-600 outline-none" />
                    </div>
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">2. Select Asset ({filteredGlobalAssets.length} found)</label>
                    <div className="grid grid-cols-1 gap-1 max-h-40 overflow-y-auto border border-slate-900 p-1 rounded-xl bg-slate-950/60">
                      {filteredGlobalAssets.map(a => (
                        <button key={a.sym} onClick={() => setSelectedGlobalSym(a.sym)} className={`px-3 py-2 rounded-lg text-left text-xs transition-all flex justify-between items-center cursor-pointer ${selectedGlobalSym === a.sym ? "bg-indigo-600 text-white font-bold" : "text-slate-400 hover:bg-slate-900 hover:text-white"}`}>
                          <span>{a.sym}</span>
                          <span className="text-[10px] opacity-60 truncate max-w-[120px]">{a.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">3. Timeframe</label>
                    <select value={selectedGlobalInterval} onChange={e => setSelectedGlobalInterval(e.target.value as any)} className="w-full bg-slate-950 border border-slate-900 rounded-xl px-4 py-2.5 text-xs text-white outline-none">
                      <option value="15m">15 Minute</option>
                      <option value="1h">1 Hour</option>
                      <option value="4h">4 Hour</option>
                      <option value="1d">Daily (1D)</option>
                    </select>
                  </div>
                  <button onClick={handleDownloadSingleGlobal} disabled={singleGlobalDownloading} className="w-full bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-3 rounded-xl font-bold text-[11px] disabled:opacity-50 transition-all uppercase tracking-wider flex items-center justify-center gap-2">
                    <Download className="h-4 w-4" /> Download CSV
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          /* ==================== INDIAN MARKETS PANEL ==================== */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              <div className="border border-slate-900 bg-slate-900/30 rounded-2xl p-6 relative overflow-hidden">
                <h3 className="text-sm font-black text-white uppercase tracking-wider mb-2 flex items-center gap-2">
                  <Coins className="h-4 w-4 text-emerald-400" />
                  Indian Equities & Index Hub
                </h3>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">
                  Full dataset coverage matching all 500 major Indian blue-chips and the Nifty 50 Index. Background jobs build files dynamically in sequential workers.
                </p>
                <div className="bg-slate-950/60 border border-slate-900 p-4 rounded-xl flex items-center justify-between gap-4">
                  <div className="space-y-0.5">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-emerald-400 block">Active Stock Universe</span>
                    <span className="text-xl font-black font-mono text-white">500 Stocks</span>
                  </div>
                  <div className="h-8 w-px bg-slate-900" />
                  <div className="space-y-0.5">
                    <span className="text-[9px] font-bold uppercase tracking-widest text-indigo-400 block">Exchange Integration</span>
                    <span className="text-xs font-bold text-white uppercase font-mono">National Stock Exchange (NSE)</span>
                  </div>
                </div>
              </div>

              <div className="border border-slate-900 bg-slate-900/40 rounded-2xl p-6">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-xs font-black text-white uppercase tracking-widest">NIFTY 500 & Index Presets</h3>
                  </div>
                  <button onClick={() => setRefreshKey(k => k + 1)} className="text-[10px] font-black text-indigo-400 hover:text-indigo-300 flex items-center gap-1">
                    <RefreshCw className="h-3 w-3" /> Reload Status
                  </button>
                </div>
                <div className="space-y-3">
                  {indianFiles.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-500 font-mono animate-pulse">Loading Indian datasets status...</div>
                  ) : (
                    indianFiles.map(f => (
                      <div key={f.filename} className="border border-slate-900/80 bg-slate-950/40 p-4 rounded-xl flex justify-between items-center gap-4">
                        <div>
                          <span className="text-xs font-bold text-white block">{f.label}</span>
                          <span className="text-[10px] font-mono text-slate-500">{f.filename}</span>
                        </div>
                        {f.exists ? (
                          <div className="flex gap-2 shrink-0">
                             <button onClick={() => handleDownloadIndianPreset(f, false)} className="text-[10px] bg-indigo-600/30 hover:bg-indigo-600/60 border border-indigo-500/30 px-3 py-1 rounded text-indigo-300 font-bold transition-all">CSV</button>
                             <button onClick={() => handleDownloadIndianPreset(f, true)} className="text-[10px] bg-emerald-600/30 hover:bg-emerald-600/60 border border-emerald-500/30 px-3 py-1 rounded text-emerald-300 font-bold transition-all">GZ</button>
                          </div>
                        ) : (
                          <span className="text-[9px] bg-amber-500/10 text-amber-500 border border-amber-500/20 px-2 py-0.5 rounded font-black tracking-widest uppercase">Not Compiled</span>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="border border-slate-900 bg-slate-900/40 rounded-2xl p-6">
                <h3 className="text-xs font-black text-white uppercase tracking-widest mb-4">Dynamic NIFTY Compiler Engine</h3>
                {indianJob && indianJob.running ? (
                  <div className="bg-slate-950 border border-indigo-500/20 rounded-xl p-4 space-y-4">
                    <div className="flex items-center justify-between border-b border-slate-900 pb-2">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-ping" />
                        <span className="text-[10px] font-bold font-mono text-emerald-400 uppercase tracking-wider">
                          GENERATING: {indianJob.total === 1 ? (indianUniverse === "niftybank" ? "NIFTY BANK INDEX" : "NIFTY 50 INDEX") : "NIFTY 500"} — {indianJob.interval?.toUpperCase()}
                        </span>
                      </div>
                      <button onClick={handleCancelIndianExporter} className="inline-flex items-center gap-1 bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 font-black text-[9px] uppercase tracking-wider px-2 py-1 rounded cursor-pointer">
                        <Square className="h-2.5 w-2.5" /> Cancel Job
                      </button>
                    </div>
                    <div>
                      <div className="flex justify-between text-[10px] font-mono text-slate-400 mb-1.5">
                        <span>{indianJob.done} / {indianJob.total}</span>
                        <span>{Math.round((indianJob.done / indianJob.total) * 100)}%</span>
                      </div>
                      <div className="w-full bg-slate-900 rounded-full h-1.5 overflow-hidden">
                        <div className="bg-indigo-500 h-1.5 rounded-full transition-all duration-300" style={{ width: `${(indianJob.done / indianJob.total) * 100}%` }} />
                      </div>
                      <div className="mt-2 text-[9px] font-mono text-slate-500 text-right">
                        {indiaETA ? indiaETA : "Calculating ETA..."}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <div>
                      <p className="text-xs text-slate-400 mb-2 leading-relaxed">
                        Select a dataset universe to build:
                      </p>
                      <div className="flex gap-2">
                        <button
                          onClick={() => setIndianUniverse("nifty50")}

                          className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-all ${
                            indianUniverse === "nifty50"
                              ? "bg-indigo-600 border-indigo-500 text-white"
                              : "bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500"
                          }`}
                        >
                          NIFTY 50 INDEX
                        </button>
                        <button
                          onClick={() => setIndianUniverse("niftybank")}
                          className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-all ${
                            indianUniverse === "niftybank"
                              ? "bg-indigo-600 border-indigo-500 text-white"
                              : "bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500"
                          }`}
                        >
                          NIFTY BANK INDEX
                        </button>
                        <button
                          onClick={() => setIndianUniverse("nifty500")}
                          className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-all ${
                            indianUniverse === "nifty500"
                              ? "bg-indigo-600 border-indigo-500 text-white"
                              : "bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-500"
                          }`}
                        >
                          NIFTY 500
                        </button>
                      </div>
                    </div>
                    
                    <div>
                      <p className="text-xs text-slate-400 mb-2 leading-relaxed">
                        Select a timeframe to rebuild and overwrite the corresponding file:
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        <button
                          onClick={() => handleStartIndianExporter("5m", indianUniverse)}
                          className="bg-slate-900/60 hover:bg-indigo-600/20 border border-slate-800 hover:border-indigo-500/40 p-3 rounded-xl transition-all cursor-pointer text-center group"
                        >
                          <span className="text-[10px] font-black font-mono text-white block mb-0.5">5 MINUTE</span>
                          <span className="text-[8px] font-bold text-slate-500 block group-hover:text-indigo-300">Max 60 Days</span>
                        </button>
                        <button
                          onClick={() => handleStartIndianExporter("1h", indianUniverse)}
                          className="bg-slate-900/60 hover:bg-indigo-600/20 border border-slate-800 hover:border-indigo-500/40 p-3 rounded-xl transition-all cursor-pointer text-center group"
                        >
                          <span className="text-[10px] font-black font-mono text-white block mb-0.5">1 HOUR</span>
                          <span className="text-[8px] font-bold text-slate-500 block group-hover:text-indigo-300">Max 2 Years</span>
                        </button>
                        <button
                          onClick={() => handleStartIndianExporter("1d", indianUniverse)}
                          className="bg-slate-900/60 hover:bg-indigo-600/20 border border-slate-800 hover:border-indigo-500/40 p-3 rounded-xl transition-all cursor-pointer text-center group"
                        >
                          <span className="text-[10px] font-black font-mono text-white block mb-0.5">DAILY (1D)</span>
                          <span className="text-[8px] font-bold text-slate-500 block group-hover:text-indigo-300">Max 10 Years</span>
                        </button>
                        <button
                          onClick={() => handleStartIndianExporter("1wk", indianUniverse)}
                          className="bg-slate-900/60 hover:bg-indigo-600/20 border border-slate-800 hover:border-indigo-500/40 p-3 rounded-xl transition-all cursor-pointer text-center group"
                        >
                          <span className="text-[10px] font-black font-mono text-white block mb-0.5">WEEKLY</span>
                          <span className="text-[8px] font-bold text-slate-500 block group-hover:text-indigo-300">Max 10 Years</span>
                        </button>
                        <button
                          onClick={() => handleStartIndianExporter("1mo", indianUniverse)}
                          className="bg-slate-900/60 hover:bg-indigo-600/20 border border-slate-800 hover:border-indigo-500/40 p-3 rounded-xl transition-all cursor-pointer text-center group col-span-2 sm:col-span-1"
                        >
                          <span className="text-[10px] font-black font-mono text-white block mb-0.5">MONTHLY</span>
                          <span className="text-[8px] font-bold text-slate-500 block group-hover:text-indigo-300">Max 10 Years</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

            </div>

            {/* Right Col: Indian Individual Stock Exporter (Cols 8-12) */}
            <div className="lg:col-span-5 space-y-6">
              
              {/* Single Stock Exporter */}
              <div className="border border-slate-900 bg-slate-900/40 rounded-2xl p-6">
                <h3 className="text-xs font-black text-white uppercase tracking-widest mb-1">
                  Single Stock Exporter
                </h3>
                <p className="text-[10px] font-mono text-slate-400 uppercase mb-4">
                  Export any single Nifty 500 stock on-the-fly to CSV
                </p>

                <div className="space-y-4">
                  <div>
                    <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">
                      1. Filter Stock
                    </label>
                    <div className="relative">
                      <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-500" />
                      <input
                        type="text"
                        placeholder="Search stock symbol or name (e.g. Reliance)..."
                        value={indiaSearch}
                        onChange={e => setIndiaSearch(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-900 focus:border-indigo-500 rounded-xl pl-9 pr-4 py-2.5 text-xs text-white placeholder-slate-600 outline-none transition-colors"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">
                      2. Select Stock ({filteredIndianStocks.length} found)
                    </label>
                    <div className="grid grid-cols-1 gap-1 max-h-40 overflow-y-auto border border-slate-900 p-1 rounded-xl bg-slate-950/60">
                      {loadingIndiaStocks ? (
                        <span className="text-[10px] font-mono text-slate-600 text-center py-6">Loading NIFTY 500 stocks...</span>
                      ) : filteredIndianStocks.length === 0 ? (
                        <span className="text-[10px] font-mono text-slate-600 text-center py-6">No stocks match search</span>
                      ) : (
                        filteredIndianStocks.map(st => (
                          <button
                            key={st.sym}
                            onClick={() => setSelectedIndiaSym(st.sym)}
                            className={`px-3 py-2 rounded-lg text-left text-xs transition-all flex justify-between items-center cursor-pointer ${
                              selectedIndiaSym === st.sym
                                ? "bg-indigo-600 text-white font-bold"
                                : "text-slate-400 hover:text-slate-200 hover:bg-slate-900/40"
                            }`}
                          >
                            <span className="font-mono">{st.sym}</span>
                            <span className="text-[9px] opacity-70 truncate max-w-[200px]">{st.name}</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-[9px] font-bold text-slate-500 uppercase tracking-widest block mb-1.5">
                        3. Timeframe
                      </label>
                      <select
                        value={selectedIndiaInterval}
                        onChange={e => setSelectedIndiaInterval(e.target.value as any)}
                        className="w-full bg-slate-950 border border-slate-900 rounded-xl px-3 py-2.5 text-xs text-slate-200 outline-none focus:border-indigo-500 cursor-pointer"
                      >
                        <option value="5m">5 Minutes (Max 60d)</option>
                        <option value="1h">Hourly (Max 2y)</option>
                        <option value="1d">Daily (Max 10y)</option>
                        <option value="1wk">Weekly (Max 10y)</option>
                        <option value="1mo">Monthly (Max 10y)</option>
                      </select>
                    </div>

                    <div className="flex items-end">
                      <button
                        onClick={handleDownloadSingleIndia}
                        disabled={singleIndiaDownloading || !selectedIndiaSym}
                        className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-900 text-white disabled:text-slate-500 text-xs font-black uppercase tracking-wider py-2.5 px-4 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed shadow-md shadow-indigo-950/20"
                      >
                        {singleIndiaDownloading ? (
                          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Export CSV
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Compression notice */}
              <div className="bg-slate-900/20 border border-slate-900/80 rounded-2xl p-5 text-xs leading-relaxed text-slate-400">
                <Info className="h-4.5 w-4.5 text-emerald-400 float-left mr-2.5 mt-0.5" />
                <div className="space-y-1">
                  <span className="font-bold text-slate-300 block text-[10px] uppercase tracking-widest">NSE Bandwidth Polite Policy</span>
                  <p className="text-[11px] leading-relaxed">
                    Nifty 500 generation fetches real NSE constituent data sequentially from Yahoo Finance using a rate-limited concurrency worker pool. A polite 250ms gap protects execution sessions from rate limits and keeps the download system extremely robust.
                  </p>
                </div>
              </div>

            </div>

          </div>
        )}

      </main>

      {/* Footer bar */}
      <footer className="border-t border-slate-950 bg-slate-950 py-6 px-6 mt-12 text-center text-slate-600 text-xs font-mono">
        <p>© 2026 Quant Exporter Hub. All data parsed directly from Yahoo Finance API streams.</p>
      </footer>
    </div>
  );
}
