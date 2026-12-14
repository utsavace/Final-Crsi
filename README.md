# Trading ERP

Ek hi app me saare trading modules. Abhi 4 modules:

| Sidebar | Kya karta hai | Code |
|---|---|---|
| 📊 ConnorsRSI Screener | CRSI(3,2,100) + ADX + EMA200 gate backtest, strict/lenient, position sizing | `server/modules/screener`, `src/modules/screener` |
| 📉 Min CRSI Ever | CRSI apne 5 lowest-ever readings ke paas (daily + weekly) | same |
| 🥣 Weekly Rounding Bottom | Weekly saucer + volume-MA U shape | same (`scanners.ts`) |
| 🗄️ Bulk Data | Global 165 assets + NSE Nifty bulk CSV exporter | `server/modules/bulkdata`, `src/modules/bulkdata` |

Strategy logic original apps se bina badle copy hua hai.

## Windows (cmd) pe chalana

Pehli baar (Node.js 20+ chahiye: https://nodejs.org se LTS install karo):

```
cd C:\path\to\trading-erp
npm install
npm run dev
```

Browser me kholo: http://localhost:3000

Band karna: cmd me `Ctrl + C`.

Agli baar sirf:

```
cd C:\path\to\trading-erp
npm run dev
```

Production mode (fast, bina dev server):

```
npm run build
npm start
```

Port badalna ho to: `set PORT=4000 && npm run dev`

## Naya module kaise jodein

1. Frontend page: `src/modules/<naam>/<Naam>Module.tsx`
2. `src/core/registry.tsx` me `hosts` aur `modules` list me ek entry
3. Server routes chahiye to: `server/modules/<naam>/index.ts` (ServerModule export) aur `server/modules/index.ts` me add
4. API paths dusre module se clash na karein (abhi wale: `/api/scan*`, `/api/stocks-count`, `/api/assets`, `/api/datasets`, `/api/india/*`, `/api/chart`, `/api/download-*`, `/api/export-all`, `/api/generate-global`, `/api/global-status`, `/api/erp/*`)

## Shared data layer

`server/core/barCache.ts`: Yahoo candles 10 min tak memory me cache. Matlab ConnorsRSI scan ke turant baad
Rounding ya Min CRSI scan chalao to 500 stocks dobara download nahi honge. Cache off karna ho to `.env` me `BAR_CACHE_MIN=0`.
Cache clear: sidebar se nahi, `POST /api/erp/cache/clear`.

Modules switch karne pe chalta hua scan / download band nahi hota (page background me zinda rehta hai).

Educational use only. Not investment advice.
