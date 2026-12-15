// FinBERT sentiment inside Node (no Python): transformers.js + ONNX port of ProsusAI/finbert.
//
// Model: Xenova/finbert (ONNX export of ProsusAI/finbert, same labels positive/negative/neutral).
// Score per headline = P(positive) - P(negative), exactly like the Python scripts.
//
// Env:
//   FINBERT_MODEL   default "Xenova/finbert"
//   FINBERT_DTYPE   "q8" (default, ~110 MB, fits Render free) or "fp32" (~440 MB, closest to Python)
//   FINBERT_IDLE_MIN  unload the model after this many idle minutes to free RAM (default 10, 0 = never)
//   HF_CACHE_DIR    where the model is downloaded (default ./.cache/hf)
import path from 'path';

const MODEL = process.env.FINBERT_MODEL || 'Xenova/finbert';
const DTYPE = (process.env.FINBERT_DTYPE || 'q8') as any;
const IDLE_MS = (process.env.FINBERT_IDLE_MIN !== undefined ? Number(process.env.FINBERT_IDLE_MIN) : 10) * 60 * 1000;

let pipe: any = null;
let loading: Promise<any> | null = null;
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let lastError: string | null = null;
let loadedAt: string | null = null;

async function getPipe() {
  if (pipe) return pipe;
  if (loading) return loading;
  loading = (async () => {
    try {
      const t = await import('@huggingface/transformers');
      t.env.cacheDir = process.env.HF_CACHE_DIR || path.join(process.cwd(), '.cache', 'hf');
      t.env.allowLocalModels = false;
      console.log(`[FinBERT] loading ${MODEL} (${DTYPE}) ... first time downloads the model`);
      pipe = await t.pipeline('text-classification', MODEL, { dtype: DTYPE });
      loadedAt = new Date().toISOString();
      lastError = null;
      console.log('[FinBERT] model ready');
      return pipe;
    } catch (e: any) {
      lastError = e?.message || String(e);
      console.error('[FinBERT] load failed:', e);
      throw e;
    } finally {
      loading = null;
    }
  })();
  return loading;
}

function touch() {
  if (!IDLE_MS) return;
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = setTimeout(async () => {
    if (!pipe) return;
    try { await pipe.dispose?.(); } catch {}
    pipe = null; loadedAt = null;
    console.log('[FinBERT] unloaded after idle (RAM freed)');
  }, IDLE_MS);
}

export interface HeadlineScore { title: string; positive: number; negative: number; neutral: number; score: number; }

/** Score headlines in batches of 16 (Python: nlp(titles, batch_size=16)). */
export async function scoreTitles(titles: string[]): Promise<HeadlineScore[]> {
  if (!titles.length) return [];
  const p = await getPipe();
  touch();
  const out: HeadlineScore[] = [];
  for (let i = 0; i < titles.length; i += 16) {
    const batch = titles.slice(i, i + 16);
    let res: any = await p(batch, { top_k: null });
    if (batch.length === 1 && res.length && !Array.isArray(res[0])) res = [res];
    res.forEach((labels: { label: string; score: number }[], j: number) => {
      const m: Record<string, number> = {};
      for (const x of labels) m[x.label.toLowerCase()] = x.score;
      const positive = m.positive ?? 0, negative = m.negative ?? 0, neutral = m.neutral ?? 0;
      out.push({ title: batch[j], positive, negative, neutral, score: positive - negative });
    });
  }
  touch();
  return out;
}

export function mood(avg: number | null): 'BULLISH' | 'BEARISH' | 'NEUTRAL' | null {
  if (avg === null) return null;
  return avg > 0.2 ? 'BULLISH' : avg < -0.2 ? 'BEARISH' : 'NEUTRAL';
}

export function finbertStatus() {
  return { model: MODEL, dtype: DTYPE, loaded: !!pipe, loading: !!loading, loadedAt, lastError };
}
