// Read the vacancy scanner's outputs: <group>_<date>.csv / latest_<group>.html (vacscan/report.py).
export const COLS = ['Organisation', 'Post / Vacancy', 'Last date', 'Type', 'Total vacancies', 'Eligibility', 'Age limit',
  'Published', 'Advt No', 'Status', 'Confidence', 'Verified', 'New?', 'Link'];

export interface VacReport { title: string; stats: string; rows: string[][]; source: string; updatedAt: string; }

/** Full CSV parser (quoted fields may contain commas and newlines). */
export function parseCsv(text: string): string[][] {
  text = text.replace(/^﻿/, '');
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') q = false;
      else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some(c => c !== '')) rows.push(row);
      row = [];
    } else cur += ch;
  }
  row.push(cur);
  if (row.some(c => c !== '')) rows.push(row);
  return rows;
}

/** Map any column order onto COLS. */
function normalize(header: string[], body: string[][]): string[][] {
  const idx = COLS.map(c => header.findIndex(h => h.trim().toLowerCase() === c.toLowerCase()));
  if (idx[0] < 0 || idx[1] < 0) throw new Error('Ye vacancy scanner ki CSV nahi lagti (Organisation / Post columns nahi mile)');
  return body.map(r => idx.map(i => (i >= 0 ? r[i] ?? '' : '')));
}

export function reportFromCsv(text: string, source: string, updatedAt: string): VacReport {
  const all = parseCsv(text);
  if (!all.length) throw new Error('CSV khaali hai');
  return { title: '', stats: '', rows: normalize(all[0], all.slice(1)), source, updatedAt };
}

const unescapeHtml = (s: string) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/** The HTML page embeds the data as `const C=[...],D=[...];let sortI=...` */
export function reportFromHtml(html: string, source: string, updatedAt: string): VacReport {
  const a = html.indexOf(',D=');
  const b = html.indexOf(';let sortI', a);
  if (a < 0 || b < 0) throw new Error('Is HTML me vacancy data nahi mila (latest_psc.html / latest_central.html / latest_other.html chahiye)');
  const cStart = html.lastIndexOf('const C=', a);
  const header: string[] = cStart >= 0 ? JSON.parse(html.slice(cStart + 8, a)) : COLS;
  const body: string[][] = JSON.parse(html.slice(a + 3, b));
  const title = unescapeHtml((/<title>([\s\S]*?)<\/title>/.exec(html)?.[1] ?? '').trim());
  const stats = unescapeHtml((/<div class="s">([\s\S]*?)<\/div>/.exec(html)?.[1] ?? '').trim());
  return { title, stats, rows: normalize(header, body), source, updatedAt };
}

export function groupFromName(name: string): 'psc' | 'central' | 'other' | null {
  const n = name.toLowerCase();
  if (/(^|[_\-\s/\\])psc/.test(n) || n.includes('latest_psc')) return 'psc';
  if (n.includes('central')) return 'central';
  if (n.includes('other') || n.includes('extra')) return 'other';
  return null;
}
