// Shared ERP data layer — small in-memory cache for fetched candles.
// Any module can wrap its own fetch function with cachedBars(key, fetcher).
// Only successful fetches are cached; failures (null) are retried next time.
// TTL default 10 min (set BAR_CACHE_MIN in .env to change, 0 = cache off).

const TTL_MS = (process.env.BAR_CACHE_MIN !== undefined ? Number(process.env.BAR_CACHE_MIN) : 10) * 60 * 1000;
const store = new Map<string, { at: number; data: any }>();
const inflight = new Map<string, Promise<any>>();

export async function cachedBars<T>(key: string, fetcher: () => Promise<T | null>): Promise<T | null> {
  if (TTL_MS > 0) {
    const hit = store.get(key);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.data as T;
    const running = inflight.get(key);
    if (running) return running as Promise<T | null>;
  }
  const p = fetcher().then((data) => {
    if (data && TTL_MS > 0) store.set(key, { at: Date.now(), data });
    return data;
  }).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export function clearBarCache() { store.clear(); }
export function barCacheSize() { return store.size; }
