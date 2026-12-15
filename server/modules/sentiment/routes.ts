// ERP module: News Sentiment (FinBERT on Google News headlines).
// Port of the user's nifty500_sentiment_gn.py (Nifty 500 scan) and stock.py (single stock).
import express from 'express';
import fs from 'fs';
import path from 'path';
import { getTitles } from './news';
import { scoreTitles, mood, finbertStatus } from './finbert';
import { loadNifty500 } from '../bulkdata/nifty500';

export const router = express.Router();

const DIR = path.join(process.cwd(), 'assets', 'sentiment');
const OUT = path.join(DIR, 'nifty500_sentiment_gn.csv');
const HEADER = 'symbol,name,headlines,score,scanned_at\n';
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

export interface SentRow { symbol: string; name: string; headlines: number; score: number | null; scanned_at?: string; }

function csvSplit(line: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}
const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

export function parseSentCsv(text: string): SentRow[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const head = csvSplit(lines[0]).map(h => h.trim().toLowerCase());
  const ix = (k: string) => head.indexOf(k);
  if (ix('symbol') < 0 || ix('score') < 0) throw new Error('CSV me "symbol" aur "score" columns chahiye');
  return lines.slice(1).map(l => {
    const c = csvSplit(l);
    const sc = c[ix('score')]?.trim();
    return {
      symbol: c[ix('symbol')]?.trim(),
      name: ix('name') >= 0 ? c[ix('name')] : '',
      headlines: ix('headlines') >= 0 ? Number(c[ix('headlines')]) || 0 : 0,
      score: sc === '' || sc === undefined || isNaN(Number(sc)) ? null : Number(sc),
      scanned_at: ix('scanned_at') >= 0 ? c[ix('scanned_at')] : undefined,
    };
  }).filter(r => r.symbol);
}
const rowLine = (r: SentRow) => `${esc(r.symbol)},${esc(r.name)},${r.headlines},${r.score ?? ''},${r.scanned_at ?? ''}\n`;

function readSaved(): { rows: SentRow[]; updatedAt: string | null } {
  if (!fs.existsSync(OUT)) return { rows: [], updatedAt: null };
  return { rows: parseSentCsv(fs.readFileSync(OUT, 'utf8')), updatedAt: fs.statSync(OUT).mtime.toISOString() };
}

// Same summary as the Python script's step 3.
function summary(rows: SentRow[]) {
  const df = rows.filter(r => r.score !== null) as (SentRow & { score: number })[];
  const good = df.filter(r => r.headlines >= 3).sort((a, b) => a.score - b.score);
  return {
    withNews: df.length,
    average: df.length ? +(df.reduce((s, r) => s + r.score, 0) / df.length).toFixed(3) : null,
    bullish: df.filter(r => r.score > 0.2).length,
    bearish: df.filter(r => r.score < -0.2).length,
    neutral: df.filter(r => r.score >= -0.2 && r.score <= 0.2).length,
    mostNegative: good.slice(0, 10),
    mostPositive: good.slice(-10).reverse(),
  };
}

router.get('/api/sentiment/status', (_req, res) => res.json(finbertStatus()));

router.get('/api/sentiment/latest', (_req, res) => {
  try {
    const { rows, updatedAt } = readSaved();
    res.json({ success: true, rows, updatedAt, summary: summary(rows) });
  } catch (e: any) { res.status(500).json({ success: false, error: e.message }); }
});

router.get('/api/sentiment/download', (_req, res) => {
  if (!fs.existsSync(OUT)) return res.status(404).json({ error: 'Abhi koi result nahi hai' });
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="nifty500_sentiment_gn.csv"');
  res.send(fs.readFileSync(OUT, 'utf8'));
});

// Upload a CSV made by the Python script (or an earlier export) to view it here.
router.post('/api/sentiment/upload', express.text({ type: '*/*', limit: '5mb' }), (req, res) => {
  try {
    const rows = parseSentCsv(String(req.body || ''));
    if (!rows.length) return res.status(400).json({ success: false, error: 'CSV khaali hai' });
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(OUT, HEADER + rows.map(rowLine).join(''));
    res.json({ success: true, count: rows.length });
  } catch (e: any) { res.status(400).json({ success: false, error: e.message }); }
});

// Single stock (stock.py): headlines with per-headline score, average and mood.
router.get('/api/sentiment/stock', async (req, res) => {
  const q = String(req.query.q || '').trim();
  const days = Math.max(1, Math.min(30, Number(req.query.days) || 7));
  if (!q) return res.status(400).json({ error: 'Stock ka naam ya symbol do' });
  try {
    // Symbol typed? Use the company name from the Nifty 500 list (like the scan does).
    const list = await loadNifty500();
    const hit = list.find(s => s.sym.toUpperCase() === q.toUpperCase());
    const name = hit ? hit.name : q;
    const titles = await getTitles(name, days, 20, !!hit);
    if (titles === null) return res.status(502).json({ error: 'Google News request fail hui. Thodi der baad try karo.' });
    if (!titles.length) return res.json({ name, symbol: hit?.sym ?? null, days, headlines: [], average: null, mood: null, note: 'Koi headline nahi mili. Naam badalkar try karein.' });
    const scored = await scoreTitles(titles);
    const avg = scored.reduce((s, h) => s + h.score, 0) / scored.length;
    res.json({ name, symbol: hit?.sym ?? null, days, headlines: scored, average: avg, mood: mood(avg) });
  } catch (e: any) {
    res.status(500).json({ error: `FinBERT error: ${e.message}` });
  }
});

// Nifty 500 scan (nifty500_sentiment_gn.py) as SSE. resume=1 skips stocks already in the saved CSV.
let scanRunning = false;
router.get('/api/sentiment/scan', async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  const send = (type: string, data: any) => res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  if (scanRunning) { send('error', { error: 'Ek sentiment scan pehle se chal raha hai.' }); return res.end(); }

  let clientGone = false;
  req.on('close', () => { clientGone = true; });
  const days = Math.max(1, Math.min(30, Number(req.query.days) || 7));
  const resume = req.query.resume === '1';
  const custom = req.query.symbols ? String(req.query.symbols).split(',').map(s => s.trim().toUpperCase()).filter(Boolean) : null;

  scanRunning = true;
  const failed: string[] = [];
  try {
    let list = await loadNifty500();
    if (custom) list = list.filter(s => custom.includes(s.sym.toUpperCase()));
    fs.mkdirSync(DIR, { recursive: true });
    const done = new Set<string>();
    if (resume && fs.existsSync(OUT)) readSaved().rows.forEach(r => done.add(r.symbol));
    else fs.writeFileSync(OUT, HEADER);

    send('start', { total: list.length, skipped: done.size });
    send('progress', { i: 0, total: list.length, sym: 'FinBERT model load ho raha hai...' });
    try { await scoreTitles(['warm up']); }
    catch (e: any) { send('error', { error: `FinBERT model load nahi hua: ${e.message}` }); return; }

    for (let i = 0; i < list.length; i++) {
      if (clientGone) break;
      const { sym, name } = list[i];
      if (done.has(sym)) continue;
      send('progress', { i: i + 1, total: list.length, sym });
      const titles = await getTitles(name, days, 15);
      if (titles === null) { failed.push(sym); await sleep(5000); continue; }   // script: "request fail, baad mein retry hoga"
      let avg: number | null = null;
      if (titles.length) {
        const sc = await scoreTitles(titles);
        avg = sc.reduce((s, h) => s + h.score, 0) / sc.length;
      }
      const row: SentRow = { symbol: sym, name, headlines: titles.length, score: avg, scanned_at: new Date().toISOString().slice(0, 10) };
      fs.appendFileSync(OUT, rowLine(row));
      send('result', row);
      await sleep(1000);
    }
    send('done', { total: list.length, failed });
  } catch (e: any) {
    send('error', { error: e.message || String(e) });
  } finally {
    scanRunning = false;
    res.end();
  }
});
