import fs from "fs";
import path from "path";

const HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  "Accept": "application/json",
};

const ASSETS = [
  // Forex (48 Pairs)
  { sym: "EURUSD=X", name: "EUR/USD", cat: "Forex" },
  { sym: "GBPUSD=X", name: "GBP/USD", cat: "Forex" },
  { sym: "USDJPY=X", name: "USD/JPY", cat: "Forex" },
  { sym: "USDCHF=X", name: "USD/CHF", cat: "Forex" },
  { sym: "USDCAD=X", name: "USD/CAD", cat: "Forex" },
  { sym: "AUDUSD=X", name: "AUD/USD", cat: "Forex" },
  { sym: "NZDUSD=X", name: "NZD/USD", cat: "Forex" },
  { sym: "EURGBP=X", name: "EUR/GBP", cat: "Forex" },
  { sym: "EURJPY=X", name: "EUR/JPY", cat: "Forex" },
  { sym: "GBPJPY=X", name: "GBP/JPY", cat: "Forex" },
  { sym: "EURCHF=X", name: "EUR/CHF", cat: "Forex" },
  { sym: "EURCAD=X", name: "EUR/CAD", cat: "Forex" },
  { sym: "EURAUD=X", name: "EUR/AUD", cat: "Forex" },
  { sym: "EURNZD=X", name: "EUR/NZD", cat: "Forex" },
  { sym: "GBPCHF=X", name: "GBP/CHF", cat: "Forex" },
  { sym: "GBPAUD=X", name: "GBP/AUD", cat: "Forex" },
  { sym: "GBPCAD=X", name: "GBP/CAD", cat: "Forex" },
  { sym: "GBPNZD=X", name: "GBP/NZD", cat: "Forex" },
  { sym: "AUDJPY=X", name: "AUD/JPY", cat: "Forex" },
  { sym: "CADJPY=X", name: "CAD/JPY", cat: "Forex" },
  { sym: "CHFJPY=X", name: "CHF/JPY", cat: "Forex" },
  { sym: "NZDJPY=X", name: "NZD/JPY", cat: "Forex" },
  { sym: "AUDCAD=X", name: "AUD/CAD", cat: "Forex" },
  { sym: "AUDCHF=X", name: "AUD/CHF", cat: "Forex" },
  { sym: "AUDNZD=X", name: "AUD/NZD", cat: "Forex" },
  { sym: "CADCHF=X", name: "CAD/CHF", cat: "Forex" },
  { sym: "NZDCAD=X", name: "NZD/CAD", cat: "Forex" },
  { sym: "NZDCHF=X", name: "NZD/CHF", cat: "Forex" },
  { sym: "USDSGD=X", name: "USD/SGD", cat: "Forex" },
  { sym: "USDHKD=X", name: "USD/HKD", cat: "Forex" },
  { sym: "USDSEK=X", name: "USD/SEK", cat: "Forex" },
  { sym: "USDDKK=X", name: "USD/DKK", cat: "Forex" },
  { sym: "USDNOK=X", name: "USD/NOK", cat: "Forex" },
  { sym: "USDMXN=X", name: "USD/MXN", cat: "Forex" },
  { sym: "USDZAR=X", name: "USD/ZAR", cat: "Forex" },
  { sym: "USDCNH=X", name: "USD/CNH", cat: "Forex" },
  { sym: "USDINR=X", name: "USD/INR", cat: "Forex" },
  { sym: "EURSGD=X", name: "EUR/SGD", cat: "Forex" },
  { sym: "EURHKD=X", name: "EUR/HKD", cat: "Forex" },
  { sym: "EURSEK=X", name: "EUR/SEK", cat: "Forex" },
  { sym: "EURNOK=X", name: "EUR/NOK", cat: "Forex" },
  { sym: "EURZAR=X", name: "EUR/ZAR", cat: "Forex" },
  { sym: "GBPSGD=X", name: "GBP/SGD", cat: "Forex" },
  { sym: "GBPHKD=X", name: "GBP/HKD", cat: "Forex" },
  { sym: "SGDJPY=X", name: "SGD/JPY", cat: "Forex" },
  { sym: "CHFSGD=X", name: "CHF/SGD", cat: "Forex" },
  { sym: "AUDCNH=X", name: "AUD/CNH", cat: "Forex" },
  { sym: "EURINR=X", name: "EUR/INR", cat: "Forex" },

  // Commodities (7 Assets)
  { sym: "GC=F", name: "Gold", cat: "Comm" },
  { sym: "SI=F", name: "Silver", cat: "Comm" },
  { sym: "CL=F", name: "WTI Oil", cat: "Comm" },
  { sym: "BZ=F", name: "Brent Oil", cat: "Comm" },
  { sym: "NG=F", name: "Nat Gas", cat: "Comm" },
  { sym: "HG=F", name: "Copper", cat: "Comm" },
  { sym: "PL=F", name: "Platinum", cat: "Comm" },

  // Crypto (10 Assets)
  { sym: "BTC-USD", name: "Bitcoin", cat: "Crypto" },
  { sym: "ETH-USD", name: "Ethereum", cat: "Crypto" },
  { sym: "SOL-USD", name: "Solana", cat: "Crypto" },
  { sym: "XRP-USD", name: "XRP", cat: "Crypto" },
  { sym: "BNB-USD", name: "BNB", cat: "Crypto" },
  { sym: "DOGE-USD", name: "Dogecoin", cat: "Crypto" },
  { sym: "ADA-USD", name: "Cardano", cat: "Crypto" },
  { sym: "AVAX-USD", name: "Avalanche", cat: "Crypto" },
  { sym: "DOT-USD", name: "Polkadot", cat: "Crypto" },
  { sym: "LINK-USD", name: "Chainlink", cat: "Crypto" },

  // Nasdaq Stocks (Top 100 Assets)
  { sym: "AAPL", name: "Apple", cat: "Stock" },
  { sym: "MSFT", name: "Microsoft", cat: "Stock" },
  { sym: "NVDA", name: "NVIDIA", cat: "Stock" },
  { sym: "TSLA", name: "Tesla", cat: "Stock" },
  { sym: "AMZN", name: "Amazon", cat: "Stock" },
  { sym: "GOOGL", name: "Alphabet A", cat: "Stock" },
  { sym: "GOOG", name: "Alphabet C", cat: "Stock" },
  { sym: "META", name: "Meta", cat: "Stock" },
  { sym: "AVGO", name: "Broadcom", cat: "Stock" },
  { sym: "COST", name: "Costco", cat: "Stock" },
  { sym: "PEP", name: "PepsiCo", cat: "Stock" },
  { sym: "ADBE", name: "Adobe", cat: "Stock" },
  { sym: "CSCO", name: "Cisco", cat: "Stock" },
  { sym: "NFLX", name: "Netflix", cat: "Stock" },
  { sym: "AMD", name: "AMD", cat: "Stock" },
  { sym: "QCOM", name: "Qualcomm", cat: "Stock" },
  { sym: "TMUS", name: "T-Mobile US", cat: "Stock" },
  { sym: "TXN", name: "Texas Instruments", cat: "Stock" },
  { sym: "AMGN", name: "Amgen", cat: "Stock" },
  { sym: "INTC", name: "Intel", cat: "Stock" },
  { sym: "ISRG", name: "Intuitive Surgical", cat: "Stock" },
  { sym: "HON", name: "Honeywell", cat: "Stock" },
  { sym: "AMAT", name: "Applied Materials", cat: "Stock" },
  { sym: "BKNG", name: "Booking Holdings", cat: "Stock" },
  { sym: "VRTX", name: "Vertex", cat: "Stock" },
  { sym: "ADP", name: "ADP", cat: "Stock" },
  { sym: "MDLZ", name: "Mondelez", cat: "Stock" },
  { sym: "GILD", name: "Gilead", cat: "Stock" },
  { sym: "LRCX", name: "Lam Research", cat: "Stock" },
  { sym: "PANW", name: "Palo Alto", cat: "Stock" },
  { sym: "REGN", name: "Regeneron", cat: "Stock" },
  { sym: "SNPS", name: "Synopsys", cat: "Stock" },
  { sym: "KLAC", name: "KLA", cat: "Stock" },
  { sym: "CDNS", name: "Cadence", cat: "Stock" },
  { sym: "ASML", name: "ASML", cat: "Stock" },
  { sym: "MELI", name: "MercadoLibre", cat: "Stock" },
  { sym: "MAR", name: "Marriott", cat: "Stock" },
  { sym: "NXPI", name: "NXP", cat: "Stock" },
  { sym: "ORLY", name: "O'Reilly", cat: "Stock" },
  { sym: "CTAS", name: "Cintas", cat: "Stock" },
  { sym: "FTNT", name: "Fortinet", cat: "Stock" },
  { sym: "MNST", name: "Monster", cat: "Stock" },
  { sym: "WDAY", name: "Workday", cat: "Stock" },
  { sym: "ADSK", name: "Autodesk", cat: "Stock" },
  { sym: "KDP", name: "Keurig Dr Pepper", cat: "Stock" },
  { sym: "PCAR", name: "PACCAR", cat: "Stock" },
  { sym: "PAYX", name: "Paychex", cat: "Stock" },
  { sym: "AEP", name: "American Electric Power", cat: "Stock" },
  { sym: "MCHP", name: "Microchip", cat: "Stock" },
  { sym: "CPRT", name: "Copart", cat: "Stock" },
  { sym: "DXCM", name: "Dexcom", cat: "Stock" },
  { sym: "ROST", name: "Ross Stores", cat: "Stock" },
  { sym: "IDXX", name: "IDEXX", cat: "Stock" },
  { sym: "ODFL", name: "Old Dominion", cat: "Stock" },
  { sym: "SBUX", name: "Starbucks", cat: "Stock" },
  { sym: "VRSK", name: "Verisk", cat: "Stock" },
  { sym: "MRVL", name: "Marvell", cat: "Stock" },
  { sym: "BKR", name: "Baker Hughes", cat: "Stock" },
  { sym: "FAST", name: "Fastenal", cat: "Stock" },
  { sym: "TEAM", name: "Atlassian", cat: "Stock" },
  { sym: "LULU", name: "Lululemon", cat: "Stock" },
  { sym: "EXC", name: "Exelon", cat: "Stock" },
  { sym: "CSGP", name: "CoStar", cat: "Stock" },
  { sym: "DDOG", name: "Datadog", cat: "Stock" },
  { sym: "CTSH", name: "Cognizant", cat: "Stock" },
  { sym: "EA", name: "EA Sports", cat: "Stock" },
  { sym: "GEHC", name: "GE HealthCare", cat: "Stock" },
  { sym: "CCEP", name: "Coca-Cola Europacific", cat: "Stock" },
  { sym: "ANSS", name: "Ansys", cat: "Stock" },
  { sym: "FANG", name: "Diamondback", cat: "Stock" },
  { sym: "ON", name: "ON Semi", cat: "Stock" },
  { sym: "GFL", name: "GFL Environmental", cat: "Stock" },
  { sym: "CDW", name: "CDW Corporation", cat: "Stock" },
  { sym: "ZS", name: "Zscaler", cat: "Stock" },
  { sym: "EBAY", name: "eBay", cat: "Stock" },
  { sym: "PPG", name: "PPG Industries", cat: "Stock" },
  { sym: "FITB", name: "Fifth Third Bancorp", cat: "Stock" },
  { sym: "SIRI", name: "Sirius XM", cat: "Stock" },
  { sym: "TTD", name: "The Trade Desk", cat: "Stock" },
  { sym: "WBD", name: "Warner Bros", cat: "Stock" },
  { sym: "ZM", name: "Zoom", cat: "Stock" },
  { sym: "SPLK", name: "Splunk", cat: "Stock" },
  { sym: "ALGN", name: "Align Technology", cat: "Stock" },
  { sym: "CEG", name: "Constellation", cat: "Stock" },
  { sym: "ILMN", name: "Illumina", cat: "Stock" },
  { sym: "MRNA", name: "Moderna", cat: "Stock" },
  { sym: "BILI", name: "Bilibili", cat: "Stock" },
  { sym: "COIN", name: "Coinbase", cat: "Stock" },
  { sym: "DKNG", name: "DraftKings", cat: "Stock" },
  { sym: "HOOD", name: "Robinhood", cat: "Stock" },
  { sym: "LCID", name: "Lucid Group", cat: "Stock" },
  { sym: "MARA", name: "Marathon Digital", cat: "Stock" },
  { sym: "MSTR", name: "MicroStrategy", cat: "Stock" },
  { sym: "PLTR", name: "Palantir", cat: "Stock" },
  { sym: "RIOT", name: "Riot", cat: "Stock" },
  { sym: "SOFI", name: "SoFi", cat: "Stock" },
  { sym: "UBER", name: "Uber", cat: "Stock" },
  { sym: "OKTA", name: "Okta", cat: "Stock" },
  { sym: "MDB", name: "MongoDB", cat: "Stock" },
  { sym: "SHOP", name: "Shopify", cat: "Stock" },
  { sym: "DD", name: "DuPont", cat: "Stock" },
  { sym: "SPOT", name: "Spotify", cat: "Stock" },
  { sym: "SONY", name: "Sony", cat: "Stock" },
  { sym: "ABNB", name: "Airbnb", cat: "Stock" },
  { sym: "SNAP", name: "Snapchat", cat: "Stock" },
  { sym: "SQ", name: "Block", cat: "Stock" },
  { sym: "PYPL", name: "PayPal", cat: "Stock" },
  { sym: "LI", name: "Li Auto", cat: "Stock" },
  { sym: "BABA", name: "Alibaba", cat: "Stock" },

  // Indices
  { sym: "^GSPC", name: "S&P 500", cat: "Index" },
  { sym: "^NDX", name: "Nasdaq 100", cat: "Index" },
  { sym: "^RUT", name: "Russell 2000", cat: "Index" },
];

function aggregate(candles, factor) {
  const out = [];
  for (let i = 0; i < candles.length; i += factor) {
    const chunk = candles.slice(i, i + factor);
    if (!chunk.length) continue;
    out.push({
      date: chunk[0].date, open: chunk[0].open,
      high: Math.max(...chunk.map(c => c.high)),
      low: Math.min(...chunk.map(c => c.low)),
      close: chunk[chunk.length - 1].close,
      volume: chunk.reduce((a, c) => a + (c.volume || 0), 0),
    });
  }
  return out;
}

async function fetchHistory(symbol, startSec, interval) {
  const now = Math.floor(Date.now() / 1000);
  let yInterval = interval, factor = 1;
  if (interval === "4h") { yInterval = "1h"; factor = 4; }

  let p1 = startSec;
  if (yInterval === "1h") { const min = now - 720 * 86400; if (p1 < min) p1 = min; }
  else if (yInterval === "15m") { const min = now - 58 * 86400; if (p1 < min) p1 = min; }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?period1=${p1}&period2=${now}&interval=${yInterval}`;
  const r = await fetch(url, { headers: HEADERS });
  if (!r.ok) throw new Error(`status ${r.status}`);
  const json = await r.json();
  const res = json?.chart?.result?.[0];
  if (!res || !res.timestamp) throw new Error("no data");

  const ts = res.timestamp;
  const q = res.indicators?.quote?.[0] || {};
  const intraday = yInterval.endsWith("h") || yInterval.endsWith("m");
  const out = [];
  for (let i = 0; i < ts.length; i++) {
    const o = q.open?.[i], h = q.high?.[i], l = q.low?.[i], c = q.close?.[i], v = q.volume?.[i];
    if (o == null || h == null || l == null || c == null) continue;
    const dt = new Date(ts[i] * 1000);
    out.push({
      date: intraday ? dt.toISOString().slice(0, 16).replace("T", " ") : dt.toISOString().slice(0, 10),
      open: o, high: h, low: l, close: c, volume: v || 0,
    });
  }
  if (!out.length) throw new Error("empty");
  return factor > 1 ? aggregate(out, factor) : out;
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const csvRow = (a, r) => `${a.sym},"${a.name}",${a.cat},${r.date},${r.open},${r.high},${r.low},${r.close},${r.volume}`;

async function fetchAll(interval, startSec, filename) {
  const header = "Symbol,Name,Category,Date,Open,High,Low,Close,Volume\n";
  const rows = [header];
  let ok = 0, fail = 0;
  console.log(`\n🔄 [${interval}] fetching → ${filename}`);
  for (const a of ASSETS) {
    try {
      const data = await fetchHistory(a.sym, startSec, interval);
      for (const r of data) rows.push(csvRow(a, r) + "\n");
      ok++;
      console.log(`  ✅ ${a.name} (${data.length} rows)`);
    } catch (e) {
      fail++;
      console.log(`  ❌ ${a.name} failed: ${e.message}`);
    }
    await sleep(250); // slightly faster than 400ms for speed
  }
  
  // Ensure directory exists
  const dir = path.dirname(filename);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  fs.writeFileSync(filename, rows.join(""));
  const mb = (fs.statSync(filename).size / 1024 / 1024).toFixed(1);
  console.log(`\n  → ${filename} saved (${ok} ok, ${fail} fail, ${mb} MB)`);
}

async function main() {
  const now = Math.floor(Date.now() / 1000);
  const start10y = now - 3650 * 86400; // 10 years
  const start2y = now - 700 * 86400;   // ~2 years (1h/4h cap)
  const start60d = now - 58 * 86400;   // 60 days (15m cap)

  console.log("═══════════════════════════════════════");
  console.log("  QUANT DESK — 10 YEAR DATA FETCHER");
  console.log("═══════════════════════════════════════");

  // Output files to a shared downloads directory
  const outDir = "./assets/downloads";
  
  await fetchAll("1d", start10y, `${outDir}/quant_10y_1d.csv`);
  await fetchAll("4h", start2y, `${outDir}/quant_5y_4h.csv`);
  await fetchAll("1h", start2y, `${outDir}/quant_5y_1h.csv`);
  await fetchAll("15m", start60d, `${outDir}/quant_5y_15m.csv`);

  console.log("\n\n✅ SAB HO GAYA! All 4 CSV files generated inside assets/downloads");
}

main().catch(e => console.error("FATAL:", e));
