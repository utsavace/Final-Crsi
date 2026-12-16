// ERP module: Govt Vacancies — wraps the user's Python "Vacancy Scanner v2" (tools/vacancy-scanner).
//
// The scanner itself is unchanged Python (needs Python, Playwright browser, Tesseract OCR), so it only
// runs where Python is installed (the user's PC). On cloud hosts (Render / AI Studio) the module still
// shows results: upload latest_<group>.html or the .csv from the PC.
//
// Results are read from (newest wins):
//   1. <scanner>/results/latest_<group>.html   (scanner folder = VAC_SCANNER_DIR or tools/vacancy-scanner)
//   2. assets/vacancies/<group>.json            (uploaded from the page)
import express from 'express';
import fs from 'fs';
import path from 'path';
import { spawn, spawnSync, ChildProcess } from 'child_process';
import { COLS, VacReport, reportFromCsv, reportFromHtml, groupFromName } from './parse';

export const router = express.Router();

const GROUPS = ['psc', 'central', 'other'] as const;
type Group = typeof GROUPS[number];
const SCANNER = path.resolve(process.env.VAC_SCANNER_DIR || path.join(process.cwd(), 'tools', 'vacancy-scanner'));
const STORE = path.join(process.cwd(), 'assets', 'vacancies');

// ---------- Python detection ----------
let pyCmd: string[] | null | undefined;
function findPython(): string[] | null {
  if (pyCmd !== undefined) return pyCmd;
  const cands: string[][] = [];
  if (process.env.VAC_PYTHON) cands.push(process.env.VAC_PYTHON.split(' '));
  if (process.platform === 'win32') cands.push(['py', '-3'], ['python']);
  else cands.push(['python3'], ['python']);
  pyCmd = null;
  for (const c of cands) {
    try {
      const r = spawnSync(c[0], [...c.slice(1), '--version'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
      if (r.status === 0 && /Python 3/.test((r.stdout || '') + (r.stderr || ''))) { pyCmd = c; break; }
    } catch { /* next */ }
  }
  return pyCmd;
}

let depsOk: boolean | undefined;
function checkDeps(py: string[]): boolean {
  if (depsOk !== undefined) return depsOk;
  try {
    const r = spawnSync(py[0], [...py.slice(1), '-c', 'import requests, bs4, fitz'], { encoding: 'utf8', timeout: 20000, windowsHide: true });
    depsOk = r.status === 0;
  } catch { depsOk = false; }
  return depsOk;
}

function envInfo() {
  const py = findPython();
  const deps = py ? checkDeps(py) : false;
  const scannerFound = fs.existsSync(path.join(SCANNER, 'run.py'));
  return {
    scannerDir: SCANNER,
    scannerFound,
    python: py ? py.join(' ') : null,
    setupDone: fs.existsSync(path.join(SCANNER, 'cache', 'setup_done.txt')),
    depsOk: deps,
    canRun: !!py && scannerFound && deps,
  };
}

// ---------- reading results ----------
function fromScannerFolder(g: Group): VacReport | null {
  const p = path.join(SCANNER, 'results', `latest_${g}.html`);
  if (!fs.existsSync(p)) return null;
  try { return reportFromHtml(fs.readFileSync(p, 'utf8'), `PC scanner: results/latest_${g}.html`, fs.statSync(p).mtime.toISOString()); }
  catch { return null; }
}
function fromStore(g: Group): VacReport | null {
  const p = path.join(STORE, `${g}.json`);
  if (!fs.existsSync(p)) return null;
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; }
}
function latest(g: Group): VacReport | null {
  const a = fromScannerFolder(g), b = fromStore(g);
  if (a && b) return a.updatedAt >= b.updatedAt ? a : b;
  return a || b;
}

router.get('/api/vacancies/env', (req, res) => {
  if (req.query.refresh === '1') { pyCmd = undefined; depsOk = undefined; }
  res.json(envInfo());
});

router.get('/api/vacancies/latest', (_req, res) => {
  const out: Record<string, VacReport | null> = {};
  for (const g of GROUPS) out[g] = latest(g);
  res.json({ success: true, cols: COLS, reports: out });
});

// Upload latest_<group>.html or <group>_<date>.csv. ?name=<file name>&group=<psc|central|other optional>
router.post('/api/vacancies/upload', express.text({ type: '*/*', limit: '20mb' }), (req, res) => {
  try {
    const name = String(req.query.name || '');
    const g = (String(req.query.group || '') || groupFromName(name)) as Group;
    if (!GROUPS.includes(g)) return res.status(400).json({ success: false, error: 'File ke naam se group samajh nahi aaya — PSC / Central / Other chuno.' });
    const body = String(req.body || '');
    const now = new Date().toISOString();
    const rep = /<html|<!doctype/i.test(body.slice(0, 500)) ? reportFromHtml(body, `Upload: ${name}`, now) : reportFromCsv(body, `Upload: ${name}`, now);
    fs.mkdirSync(STORE, { recursive: true });
    fs.writeFileSync(path.join(STORE, `${g}.json`), JSON.stringify(rep));
    res.json({ success: true, group: g, count: rep.rows.length });
  } catch (e: any) { res.status(400).json({ success: false, error: e.message }); }
});

// ---------- running the Python scanner (only where Python is installed) ----------
const job: { running: boolean; what: string | null; startedAt: string | null; endedAt: string | null; exitCode: number | null; log: string[] } =
  { running: false, what: null, startedAt: null, endedAt: null, exitCode: null, log: [] };
let child: ChildProcess | null = null;
const pushLog = (s: string) => {
  for (const line of s.split(/\r?\n/)) if (line.trim()) job.log.push(line);
  if (job.log.length > 800) job.log.splice(0, job.log.length - 800);
};

router.get('/api/vacancies/run-status', (_req, res) => res.json({ ...job, log: job.log.slice(-300) }));

router.post('/api/vacancies/run', (req, res) => {
  const what = String(req.query.what || 'psc');
  if (!['psc', 'central', 'other', 'all', 'update-sources'].includes(what)) return res.status(400).json({ error: 'what galat hai' });
  if (job.running) return res.status(409).json({ error: `Scan pehle se chal raha hai (${job.what})` });
  const env = envInfo();
  if (!env.canRun) return res.status(400).json({ error: !env.scannerFound ? `Scanner folder nahi mila: ${SCANNER}`
    : !env.python ? 'Is server pe Python 3 nahi mila. Scan apne PC pe chalao (npm run dev) ya result upload karo.'
    : 'Python packages nahi mile. Scanner folder me setup_windows.bat ek baar chalao.' });

  const args = [...env.python!.split(' ').slice(1), 'run.py', what];
  if (what !== 'update-sources') args.push('--no-open');
  if (req.query.insecure === '1') args.push('--insecure');
  if (req.query.only) args.push('--only', String(req.query.only));

  Object.assign(job, { running: true, what, startedAt: new Date().toISOString(), endedAt: null, exitCode: null, log: [] });
  pushLog(`> ${env.python} ${args.slice(env.python!.split(' ').length - 1).join(' ')}   (folder: ${SCANNER})`);
  if (!env.setupDone) pushLog('Note: setup_windows.bat abhi tak nahi chala (cache/setup_done.txt nahi mila). Browser/OCR ke bina kuch notices nahi padhe jayenge.');
  try {
    child = spawn(env.python!.split(' ')[0], args, { cwd: SCANNER, env: { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' }, windowsHide: true });
  } catch (e: any) {
    Object.assign(job, { running: false, exitCode: -1, endedAt: new Date().toISOString() });
    pushLog(`Start fail: ${e.message}`);
    return res.status(500).json({ error: e.message });
  }
  child.stdout?.on('data', d => pushLog(d.toString('utf8')));
  child.stderr?.on('data', d => pushLog(d.toString('utf8')));
  child.on('error', e => pushLog(`Error: ${e.message}`));
  child.on('close', code => {
    Object.assign(job, { running: false, exitCode: code, endedAt: new Date().toISOString() });
    pushLog(code === 0 ? 'Scan pura ho gaya. Results reload karo.' : `Scan band hua (exit code ${code}).`);
    child = null;
  });
  res.json({ success: true });
});

router.post('/api/vacancies/stop', (_req, res) => {
  if (!child || !job.running) return res.json({ success: true, message: 'Kuch nahi chal raha' });
  const pid = child.pid;
  if (process.platform === 'win32' && pid) spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true });
  else child.kill('SIGTERM');
  pushLog('Stop dabaya gaya.');
  res.json({ success: true });
});
