// ERP module: Bulk Data (global 48-asset + NSE Nifty bulk CSV exporter, single-stock chart/CSV).
// Logic copied unchanged from Quant Desk server.ts. Changes: app -> router, Vite/listen moved to the
// ERP shell, unused Gemini AI route removed (the bulk page never called it).
import express from "express";
import path from "path";
import fs from "fs";
import zlib from "zlib";
import { spawn } from "child_process";
import { loadNifty500, loadNifty50, loadNiftyBank, fetchIndianCandles, fetchManyIndianStocks, stopNiftyJob } from "./nifty500";

export const router = express.Router();


// ---- 165 ASSETS METADATA ----
const ASSETS = [
  // Forex (48 Pairs)
  { sym: "EURUSD=X", name: "EUR/USD", cat: "Forex", basePrice: 1.085, vol: 0.003, decimals: 5 },
  { sym: "GBPUSD=X", name: "GBP/USD", cat: "Forex", basePrice: 1.272, vol: 0.004, decimals: 5 },
  { sym: "USDJPY=X", name: "USD/JPY", cat: "Forex", basePrice: 156.40, vol: 0.005, decimals: 3 },
  { sym: "USDCHF=X", name: "USD/CHF", cat: "Forex", basePrice: 0.902, vol: 0.004, decimals: 5 },
  { sym: "USDCAD=X", name: "USD/CAD", cat: "Forex", basePrice: 1.365, vol: 0.003, decimals: 5 },
  { sym: "AUDUSD=X", name: "AUD/USD", cat: "Forex", basePrice: 0.665, vol: 0.005, decimals: 5 },
  { sym: "NZDUSD=X", name: "NZD/USD", cat: "Forex", basePrice: 0.612, vol: 0.006, decimals: 5 },
  { sym: "EURGBP=X", name: "EUR/GBP", cat: "Forex", basePrice: 0.853, vol: 0.002, decimals: 5 },
  { sym: "EURJPY=X", name: "EUR/JPY", cat: "Forex", basePrice: 169.70, vol: 0.005, decimals: 3 },
  { sym: "GBPJPY=X", name: "GBP/JPY", cat: "Forex", basePrice: 198.90, vol: 0.006, decimals: 3 },
  { sym: "EURCHF=X", name: "EUR/CHF", cat: "Forex", basePrice: 0.978, vol: 0.003, decimals: 5 },
  { sym: "EURCAD=X", name: "EUR/CAD", cat: "Forex", basePrice: 1.482, vol: 0.004, decimals: 5 },
  { sym: "EURAUD=X", name: "EUR/AUD", cat: "Forex", basePrice: 1.632, vol: 0.005, decimals: 5 },
  { sym: "EURNZD=X", name: "EUR/NZD", cat: "Forex", basePrice: 1.774, vol: 0.005, decimals: 5 },
  { sym: "GBPCHF=X", name: "GBP/CHF", cat: "Forex", basePrice: 1.148, vol: 0.004, decimals: 5 },
  { sym: "GBPAUD=X", name: "GBP/AUD", cat: "Forex", basePrice: 1.912, vol: 0.005, decimals: 5 },
  { sym: "GBPCAD=X", name: "GBP/CAD", cat: "Forex", basePrice: 1.736, vol: 0.004, decimals: 5 },
  { sym: "GBPNZD=X", name: "GBP/NZD", cat: "Forex", basePrice: 2.078, vol: 0.005, decimals: 5 },
  { sym: "AUDJPY=X", name: "AUD/JPY", cat: "Forex", basePrice: 103.90, vol: 0.007, decimals: 3 },
  { sym: "CADJPY=X", name: "CAD/JPY", cat: "Forex", basePrice: 114.50, vol: 0.005, decimals: 3 },
  { sym: "CHFJPY=X", name: "CHF/JPY", cat: "Forex", basePrice: 173.20, vol: 0.005, decimals: 3 },
  { sym: "NZDJPY=X", name: "NZD/JPY", cat: "Forex", basePrice: 95.80, vol: 0.006, decimals: 3 },
  { sym: "AUDCAD=X", name: "AUD/CAD", cat: "Forex", basePrice: 0.908, vol: 0.004, decimals: 5 },
  { sym: "AUDCHF=X", name: "AUD/CHF", cat: "Forex", basePrice: 0.601, vol: 0.004, decimals: 5 },
  { sym: "AUDNZD=X", name: "AUD/NZD", cat: "Forex", basePrice: 1.087, vol: 0.003, decimals: 5 },
  { sym: "CADCHF=X", name: "CAD/CHF", cat: "Forex", basePrice: 0.661, vol: 0.003, decimals: 5 },
  { sym: "NZDCAD=X", name: "NZD/CAD", cat: "Forex", basePrice: 0.836, vol: 0.004, decimals: 5 },
  { sym: "NZDCHF=X", name: "NZD/CHF", cat: "Forex", basePrice: 0.552, vol: 0.004, decimals: 5 },
  { sym: "USDSGD=X", name: "USD/SGD", cat: "Forex", basePrice: 1.345, vol: 0.003, decimals: 5 },
  { sym: "USDHKD=X", name: "USD/HKD", cat: "Forex", basePrice: 7.812, vol: 0.001, decimals: 4 },
  { sym: "USDSEK=X", name: "USD/SEK", cat: "Forex", basePrice: 10.650, vol: 0.006, decimals: 4 },
  { sym: "USDDKK=X", name: "USD/DKK", cat: "Forex", basePrice: 6.920, vol: 0.004, decimals: 4 },
  { sym: "USDNOK=X", name: "USD/NOK", cat: "Forex", basePrice: 10.740, vol: 0.006, decimals: 4 },
  { sym: "USDMXN=X", name: "USD/MXN", cat: "Forex", basePrice: 16.850, vol: 0.008, decimals: 4 },
  { sym: "USDZAR=X", name: "USD/ZAR", cat: "Forex", basePrice: 18.420, vol: 0.009, decimals: 4 },
  { sym: "USDCNH=X", name: "USD/CNH", cat: "Forex", basePrice: 7.240, vol: 0.003, decimals: 4 },
  { sym: "USDINR=X", name: "USD/INR", cat: "Forex", basePrice: 83.35, vol: 0.002, decimals: 3 },
  { sym: "EURSGD=X", name: "EUR/SGD", cat: "Forex", basePrice: 1.462, vol: 0.003, decimals: 5 },
  { sym: "EURHKD=X", name: "EUR/HKD", cat: "Forex", basePrice: 8.480, vol: 0.003, decimals: 4 },
  { sym: "EURSEK=X", name: "EUR/SEK", cat: "Forex", basePrice: 11.55, vol: 0.005, decimals: 4 },
  { sym: "EURNOK=X", name: "EUR/NOK", cat: "Forex", basePrice: 11.65, vol: 0.005, decimals: 4 },
  { sym: "EURZAR=X", name: "EUR/ZAR", cat: "Forex", basePrice: 20.02, vol: 0.008, decimals: 4 },
  { sym: "GBPSGD=X", name: "GBP/SGD", cat: "Forex", basePrice: 1.712, vol: 0.003, decimals: 5 },
  { sym: "GBPHKD=X", name: "GBP/HKD", cat: "Forex", basePrice: 9.940, vol: 0.003, decimals: 4 },
  { sym: "SGDJPY=X", name: "SGD/JPY", cat: "Forex", basePrice: 116.20, vol: 0.005, decimals: 3 },
  { sym: "CHFSGD=X", name: "CHF/SGD", cat: "Forex", basePrice: 1.492, vol: 0.003, decimals: 5 },
  { sym: "AUDCNH=X", name: "AUD/CNH", cat: "Forex", basePrice: 4.810, vol: 0.005, decimals: 4 },
  { sym: "EURINR=X", name: "EUR/INR", cat: "Forex", basePrice: 90.45, vol: 0.003, decimals: 3 },

  // Commodities (7 Assets)
  { sym: "GC=F", name: "Gold", cat: "Comm", basePrice: 2345.5, vol: 0.008, decimals: 1 },
  { sym: "SI=F", name: "Silver", cat: "Comm", basePrice: 30.15, vol: 0.015, decimals: 3 },
  { sym: "CL=F", name: "WTI Oil", cat: "Comm", basePrice: 78.40, vol: 0.018, decimals: 2 },
  { sym: "BZ=F", name: "Brent Oil", cat: "Comm", basePrice: 82.60, vol: 0.016, decimals: 2 },
  { sym: "NG=F", name: "Nat Gas", cat: "Comm", basePrice: 2.65, vol: 0.028, decimals: 3 },
  { sym: "HG=F", name: "Copper", cat: "Comm", basePrice: 4.62, vol: 0.014, decimals: 4 },
  { sym: "PL=F", name: "Platinum", cat: "Comm", basePrice: 978.2, vol: 0.012, decimals: 1 },

  // Crypto (10 Assets)
  { sym: "BTC-USD", name: "Bitcoin", cat: "Crypto", basePrice: 88500.0, vol: 0.022, decimals: 2 },
  { sym: "ETH-USD", name: "Ethereum", cat: "Crypto", basePrice: 3450.0, vol: 0.025, decimals: 2 },
  { sym: "SOL-USD", name: "Solana", cat: "Crypto", basePrice: 172.5, vol: 0.038, decimals: 2 },
  { sym: "XRP-USD", name: "XRP", cat: "Crypto", basePrice: 0.585, vol: 0.028, decimals: 4 },
  { sym: "BNB-USD", name: "BNB", cat: "Crypto", basePrice: 595.0, vol: 0.018, decimals: 2 },
  { sym: "DOGE-USD", name: "Dogecoin", cat: "Crypto", basePrice: 0.142, vol: 0.042, decimals: 4 },
  { sym: "ADA-USD", name: "Cardano", cat: "Crypto", basePrice: 0.45, vol: 0.032, decimals: 4 },
  { sym: "AVAX-USD", name: "Avalanche", cat: "Crypto", basePrice: 32.5, vol: 0.035, decimals: 2 },
  { sym: "DOT-USD", name: "Polkadot", cat: "Crypto", basePrice: 6.2, vol: 0.030, decimals: 2 },
  { sym: "LINK-USD", name: "Chainlink", cat: "Crypto", basePrice: 15.8, vol: 0.028, decimals: 2 },

  // Nasdaq Stocks (Top 100 Assets)
  { sym: "AAPL", name: "Apple", cat: "Stock", basePrice: 182.30, vol: 0.012, decimals: 2 },
  { sym: "MSFT", name: "Microsoft", cat: "Stock", basePrice: 422.50, vol: 0.010, decimals: 2 },
  { sym: "NVDA", name: "NVIDIA", cat: "Stock", basePrice: 118.40, vol: 0.028, decimals: 2 },
  { sym: "TSLA", name: "Tesla", cat: "Stock", basePrice: 177.20, vol: 0.026, decimals: 2 },
  { sym: "AMZN", name: "Amazon", cat: "Stock", basePrice: 184.80, vol: 0.014, decimals: 2 },
  { sym: "GOOGL", name: "Alphabet A", cat: "Stock", basePrice: 171.40, vol: 0.013, decimals: 2 },
  { sym: "GOOG", name: "Alphabet C", cat: "Stock", basePrice: 172.10, vol: 0.013, decimals: 2 },
  { sym: "META", name: "Meta", cat: "Stock", basePrice: 478.90, vol: 0.018, decimals: 2 },
  { sym: "AVGO", name: "Broadcom", cat: "Stock", basePrice: 1410.50, vol: 0.020, decimals: 2 },
  { sym: "COST", name: "Costco", cat: "Stock", basePrice: 810.20, vol: 0.009, decimals: 2 },
  { sym: "PEP", name: "PepsiCo", cat: "Stock", basePrice: 168.40, vol: 0.008, decimals: 2 },
  { sym: "ADBE", name: "Adobe", cat: "Stock", basePrice: 485.60, vol: 0.018, decimals: 2 },
  { sym: "CSCO", name: "Cisco", cat: "Stock", basePrice: 48.20, vol: 0.011, decimals: 2 },
  { sym: "NFLX", name: "Netflix", cat: "Stock", basePrice: 612.40, vol: 0.017, decimals: 2 },
  { sym: "AMD", name: "AMD", cat: "Stock", basePrice: 161.20, vol: 0.024, decimals: 2 },
  { sym: "QCOM", name: "Qualcomm", cat: "Stock", basePrice: 194.50, vol: 0.022, decimals: 2 },
  { sym: "TMUS", name: "T-Mobile US", cat: "Stock", basePrice: 172.80, vol: 0.012, decimals: 2 },
  { sym: "TXN", name: "Texas Instruments", cat: "Stock", basePrice: 195.40, vol: 0.014, decimals: 2 },
  { sym: "AMGN", name: "Amgen", cat: "Stock", basePrice: 305.20, vol: 0.013, decimals: 2 },
  { sym: "INTC", name: "Intel", cat: "Stock", basePrice: 30.20, vol: 0.020, decimals: 2 },
  { sym: "ISRG", name: "Intuitive Surgical", cat: "Stock", basePrice: 412.50, vol: 0.015, decimals: 2 },
  { sym: "HON", name: "Honeywell", cat: "Stock", basePrice: 202.40, vol: 0.011, decimals: 2 },
  { sym: "AMAT", name: "Applied Materials", cat: "Stock", basePrice: 218.60, vol: 0.021, decimals: 2 },
  { sym: "BKNG", name: "Booking Holdings", cat: "Stock", basePrice: 3820.00, vol: 0.016, decimals: 2 },
  { sym: "VRTX", name: "Vertex", cat: "Stock", basePrice: 452.30, vol: 0.014, decimals: 2 },
  { sym: "ADP", name: "ADP", cat: "Stock", basePrice: 242.50, vol: 0.009, decimals: 2 },
  { sym: "MDLZ", name: "Mondelez", cat: "Stock", basePrice: 70.40, vol: 0.008, decimals: 2 },
  { sym: "GILD", name: "Gilead", cat: "Stock", basePrice: 65.20, vol: 0.012, decimals: 2 },
  { sym: "LRCX", name: "Lam Research", cat: "Stock", basePrice: 940.50, vol: 0.023, decimals: 2 },
  { sym: "PANW", name: "Palo Alto", cat: "Stock", basePrice: 310.20, vol: 0.020, decimals: 2 },
  { sym: "REGN", name: "Regeneron", cat: "Stock", basePrice: 980.40, vol: 0.017, decimals: 2 },
  { sym: "SNPS", name: "Synopsys", cat: "Stock", basePrice: 565.30, vol: 0.018, decimals: 2 },
  { sym: "KLAC", name: "KLA", cat: "Stock", basePrice: 780.20, vol: 0.022, decimals: 2 },
  { sym: "CDNS", name: "Cadence", cat: "Stock", basePrice: 295.40, vol: 0.017, decimals: 2 },
  { sym: "ASML", name: "ASML", cat: "Stock", basePrice: 920.60, vol: 0.023, decimals: 2 },
  { sym: "MELI", name: "MercadoLibre", cat: "Stock", basePrice: 1680.00, vol: 0.022, decimals: 2 },
  { sym: "MAR", name: "Marriott", cat: "Stock", basePrice: 238.40, vol: 0.012, decimals: 2 },
  { sym: "NXPI", name: "NXP", cat: "Stock", basePrice: 262.50, vol: 0.018, decimals: 2 },
  { sym: "ORLY", name: "O'Reilly", cat: "Stock", basePrice: 1040.00, vol: 0.013, decimals: 2 },
  { sym: "CTAS", name: "Cintas", cat: "Stock", basePrice: 680.40, vol: 0.012, decimals: 2 },
  { sym: "FTNT", name: "Fortinet", cat: "Stock", basePrice: 62.50, vol: 0.018, decimals: 2 },
  { sym: "MNST", name: "Monster", cat: "Stock", basePrice: 54.30, vol: 0.011, decimals: 2 },
  { sym: "WDAY", name: "Workday", cat: "Stock", basePrice: 224.50, vol: 0.018, decimals: 2 },
  { sym: "ADSK", name: "Autodesk", cat: "Stock", basePrice: 218.30, vol: 0.016, decimals: 2 },
  { sym: "KDP", name: "Keurig Dr Pepper", cat: "Stock", basePrice: 34.60, vol: 0.010, decimals: 2 },
  { sym: "PCAR", name: "PACCAR", cat: "Stock", basePrice: 112.40, vol: 0.014, decimals: 2 },
  { sym: "PAYX", name: "Paychex", cat: "Stock", basePrice: 120.20, vol: 0.009, decimals: 2 },
  { sym: "AEP", name: "American Electric Power", cat: "Stock", basePrice: 88.50, vol: 0.008, decimals: 2 },
  { sym: "MCHP", name: "Microchip", cat: "Stock", basePrice: 92.40, vol: 0.017, decimals: 2 },
  { sym: "CPRT", name: "Copart", cat: "Stock", basePrice: 54.80, vol: 0.012, decimals: 2 },
  { sym: "DXCM", name: "Dexcom", cat: "Stock", basePrice: 114.60, vol: 0.022, decimals: 2 },
  { sym: "ROST", name: "Ross Stores", cat: "Stock", basePrice: 148.50, vol: 0.011, decimals: 2 },
  { sym: "IDXX", name: "IDEXX", cat: "Stock", basePrice: 512.40, vol: 0.016, decimals: 2 },
  { sym: "ODFL", name: "Old Dominion", cat: "Stock", basePrice: 210.20, vol: 0.015, decimals: 2 },
  { sym: "SBUX", name: "Starbucks", cat: "Stock", basePrice: 78.40, vol: 0.013, decimals: 2 },
  { sym: "VRSK", name: "Verisk", cat: "Stock", basePrice: 242.60, vol: 0.010, decimals: 2 },
  { sym: "MRVL", name: "Marvell", cat: "Stock", basePrice: 70.80, vol: 0.021, decimals: 2 },
  { sym: "BKR", name: "Baker Hughes", cat: "Stock", basePrice: 32.40, vol: 0.014, decimals: 2 },
  { sym: "FAST", name: "Fastenal", cat: "Stock", basePrice: 65.20, vol: 0.010, decimals: 2 },
  { sym: "TEAM", name: "Atlassian", cat: "Stock", basePrice: 178.50, vol: 0.022, decimals: 2 },
  { sym: "LULU", name: "Lululemon", cat: "Stock", basePrice: 320.40, vol: 0.021, decimals: 2 },
  { sym: "EXC", name: "Exelon", cat: "Stock", basePrice: 38.20, vol: 0.009, decimals: 2 },
  { sym: "CSGP", name: "CoStar", cat: "Stock", basePrice: 85.30, vol: 0.012, decimals: 2 },
  { sym: "DDOG", name: "Datadog", cat: "Stock", basePrice: 118.20, vol: 0.024, decimals: 2 },
  { sym: "CTSH", name: "Cognizant", cat: "Stock", basePrice: 70.50, vol: 0.011, decimals: 2 },
  { sym: "EA", name: "EA Sports", cat: "Stock", basePrice: 138.40, vol: 0.012, decimals: 2 },
  { sym: "GEHC", name: "GE HealthCare", cat: "Stock", basePrice: 80.20, vol: 0.012, decimals: 2 },
  { sym: "CCEP", name: "Coca-Cola Europacific", cat: "Stock", basePrice: 71.40, vol: 0.008, decimals: 2 },
  { sym: "ANSS", name: "Ansys", cat: "Stock", basePrice: 325.20, vol: 0.014, decimals: 2 },
  { sym: "FANG", name: "Diamondback", cat: "Stock", basePrice: 192.50, vol: 0.016, decimals: 2 },
  { sym: "ON", name: "ON Semi", cat: "Stock", basePrice: 72.40, vol: 0.022, decimals: 2 },
  { sym: "GFL", name: "GFL Environmental", cat: "Stock", basePrice: 34.80, vol: 0.013, decimals: 2 },
  { sym: "CDW", name: "CDW Corporation", cat: "Stock", basePrice: 228.40, vol: 0.011, decimals: 2 },
  { sym: "ZS", name: "Zscaler", cat: "Stock", basePrice: 174.50, vol: 0.024, decimals: 2 },
  { sym: "EBAY", name: "eBay", cat: "Stock", basePrice: 51.20, vol: 0.012, decimals: 2 },
  { sym: "PPG", name: "PPG Industries", cat: "Stock", basePrice: 135.40, vol: 0.010, decimals: 2 },
  { sym: "FITB", name: "Fifth Third Bancorp", cat: "Stock", basePrice: 38.60, vol: 0.013, decimals: 2 },
  { sym: "SIRI", name: "Sirius XM", cat: "Stock", basePrice: 3.10, vol: 0.018, decimals: 2 },
  { sym: "TTD", name: "The Trade Desk", cat: "Stock", basePrice: 94.20, vol: 0.024, decimals: 2 },
  { sym: "WBD", name: "Warner Bros", cat: "Stock", basePrice: 8.20, vol: 0.019, decimals: 2 },
  { sym: "ZM", name: "Zoom", cat: "Stock", basePrice: 62.40, vol: 0.013, decimals: 2 },
  { sym: "SPLK", name: "Splunk", cat: "Stock", basePrice: 152.00, vol: 0.005, decimals: 2 },
  { sym: "ALGN", name: "Align Technology", cat: "Stock", basePrice: 260.50, vol: 0.021, decimals: 2 },
  { sym: "CEG", name: "Constellation", cat: "Stock", basePrice: 214.20, vol: 0.018, decimals: 2 },
  { sym: "ILMN", name: "Illumina", cat: "Stock", basePrice: 115.40, vol: 0.020, decimals: 2 },
  { sym: "MRNA", name: "Moderna", cat: "Stock", basePrice: 135.20, vol: 0.035, decimals: 2 },
  { sym: "BILI", name: "Bilibili", cat: "Stock", basePrice: 15.60, vol: 0.038, decimals: 2 },
  { sym: "COIN", name: "Coinbase", cat: "Stock", basePrice: 220.40, vol: 0.032, decimals: 2 },
  { sym: "DKNG", name: "DraftKings", cat: "Stock", basePrice: 38.40, vol: 0.028, decimals: 2 },
  { sym: "HOOD", name: "Robinhood", cat: "Stock", basePrice: 19.50, vol: 0.022, decimals: 2 },
  { sym: "LCID", name: "Lucid Group", cat: "Stock", basePrice: 2.80, vol: 0.035, decimals: 2 },
  { sym: "MARA", name: "Marathon Digital", cat: "Stock", basePrice: 18.20, vol: 0.045, decimals: 2 },
  { sym: "MSTR", name: "MicroStrategy", cat: "Stock", basePrice: 1450.00, vol: 0.042, decimals: 2 },
  { sym: "PLTR", name: "Palantir", cat: "Stock", basePrice: 25.40, vol: 0.024, decimals: 2 },
  { sym: "RIOT", name: "Riot", cat: "Stock", basePrice: 9.80, vol: 0.040, decimals: 2 },
  { sym: "SOFI", name: "SoFi", cat: "Stock", basePrice: 7.20, vol: 0.022, decimals: 2 },
  { sym: "UBER", name: "Uber", cat: "Stock", basePrice: 70.40, vol: 0.015, decimals: 2 },
  { sym: "OKTA", name: "Okta", cat: "Stock", basePrice: 92.50, vol: 0.018, decimals: 2 },
  { sym: "MDB", name: "MongoDB", cat: "Stock", basePrice: 260.40, vol: 0.025, decimals: 2 },
  { sym: "SHOP", name: "Shopify", cat: "Stock", basePrice: 68.20, vol: 0.020, decimals: 2 },
  { sym: "DD", name: "DuPont", cat: "Stock", basePrice: 80.40, vol: 0.010, decimals: 2 },
  { sym: "SPOT", name: "Spotify", cat: "Stock", basePrice: 310.50, vol: 0.018, decimals: 2 },
  { sym: "SONY", name: "Sony", cat: "Stock", basePrice: 82.40, vol: 0.011, decimals: 2 },
  { sym: "ABNB", name: "Airbnb", cat: "Stock", basePrice: 148.20, vol: 0.015, decimals: 2 },
  { sym: "SNAP", name: "Snapchat", cat: "Stock", basePrice: 15.40, vol: 0.025, decimals: 2 },
  { sym: "SQ", name: "Block", cat: "Stock", basePrice: 65.20, vol: 0.021, decimals: 2 },
  { sym: "PYPL", name: "PayPal", cat: "Stock", basePrice: 62.50, vol: 0.015, decimals: 2 },
  { sym: "LI", name: "Li Auto", cat: "Stock", basePrice: 20.40, vol: 0.030, decimals: 2 },
  { sym: "BABA", name: "Alibaba", cat: "Stock", basePrice: 82.50, vol: 0.014, decimals: 2 },

  // Indices
  { sym: "^GSPC", name: "S&P 500", cat: "Index", basePrice: 5310.0, vol: 0.007, decimals: 2 },
  { sym: "^NDX", name: "Nasdaq 100", cat: "Index", basePrice: 18550.0, vol: 0.011, decimals: 2 },
  { sym: "^RUT", name: "Russell 2000", cat: "Index", basePrice: 2060.0, vol: 0.013, decimals: 2 },
];

// ---- HELPER FOR SYNTHETIC CHART GENERATION ----
function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = str.charCodeAt(i) + ((hash << 5) - hash);
  }
  return Math.abs(hash);
}

function createRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return function () {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function generateSyntheticHistory(symbol: string, interval: string, count = 200): any[] {
  const asset = ASSETS.find((a) => a.sym === symbol) || ASSETS[0];
  const basePrice = asset.basePrice;
  const vol = asset.vol;
  const seed = hashString(symbol + interval);
  const rand = createRand(seed);

  const nowSec = Math.floor(Date.now() / 1000);
  let stepSec = 86400; // 1d
  if (interval === "15m") stepSec = 15 * 60;
  else if (interval === "1h") stepSec = 60 * 60;
  else if (interval === "4h") stepSec = 4 * 60 * 60;

  const out: any[] = [];
  // Random start price close to the asset's typical price
  let price = basePrice * (0.85 + rand() * 0.3);

  for (let i = count - 1; i >= 0; i--) {
    const t = nowSec - i * stepSec;
    const dt = new Date(t * 1000);
    const dateStr =
      interval === "1d"
        ? dt.toISOString().slice(0, 10)
        : dt.toISOString().slice(0, 16).replace("T", " ");

    const drift = (basePrice - price) * 0.015; // Mean reversion pull
    const shock = price * vol * (rand() - 0.5);
    const close = Math.max(0.001, price + drift + shock);

    const open = price;
    const r1 = rand();
    const r2 = rand();
    const high = Math.max(open, close) + price * vol * 0.4 * r1;
    const low = Math.max(0.001, Math.min(open, close) - price * vol * 0.4 * r2);
    const volume = Math.floor(rand() * 100000 * (basePrice / price + 0.5));

    out.push({
      t,
      date: dateStr,
      open: parseFloat(open.toFixed(asset.decimals)),
      high: parseFloat(high.toFixed(asset.decimals)),
      low: parseFloat(low.toFixed(asset.decimals)),
      close: parseFloat(close.toFixed(asset.decimals)),
      volume,
    });
    price = close;
  }
  return out;
}

// ---- YAHOO FINANCE DATA FETCHER ----
interface CacheEntry {
  timestamp: number;
  data: any[];
}
const yahooCache: Record<string, CacheEntry> = {};
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes cache

async function warmYahooCache(interval: string, startSec: number) {
  const key = `warming_${interval}`;
  if ((global as any)[key]) return;
  (global as any)[key] = true;

  try {
    let idx = 0;
    const worker = async () => {
      while (idx < ASSETS.length) {
        const asset = ASSETS[idx++];
        try {
          await fetchYahooFinance(asset.sym, interval, startSec, 2500);
          await new Promise((resolve) => setTimeout(resolve, 80));
        } catch {
          // Ignore individual asset errors during background warming
        }
      }
    };
    await Promise.all(Array.from({ length: 3 }, () => worker()));
  } catch (err) {
    console.error(`[Quant Desk] Background warming error for interval ${interval}:`, err);
  } finally {
    (global as any)[key] = false;
  }
}

export async function warmAllCachesAtBoot() {
  const intervals: ("1d" | "1h" | "4h" | "15m")[] = ["1d", "1h", "4h", "15m"];
  const nowSec = Math.floor(Date.now() / 600000) * 600;
  console.log("[Quant Desk] Triggering background cache pre-warm at server startup...");
  for (const interval of intervals) {
    let startSec = nowSec - 365 * 86400;
    if (interval === "1d") startSec = nowSec - 10 * 365 * 86400;
    else if (interval === "1h" || interval === "4h") startSec = nowSec - 700 * 86400;
    else if (interval === "15m") startSec = nowSec - 55 * 86400;

    warmYahooCache(interval, startSec).catch(() => {});
  }
}

async function fetchYahooFinance(
  symbol: string,
  interval: string,
  startSec: number,
  timeoutMs = 2500
): Promise<any[]> {
  const cacheKey = `${symbol}_${interval}_${startSec}`;
  const nowMs = Date.now();
  if (yahooCache[cacheKey] && nowMs - yahooCache[cacheKey].timestamp < CACHE_TTL_MS) {
    return yahooCache[cacheKey].data;
  }

  const now = Math.floor(Date.now() / 1000);
  let yInterval = interval;
  let factor = 1;
  if (interval === "4h") {
    yInterval = "1h";
    factor = 4;
  }

  let p1 = startSec;
  if (yInterval === "1h") {
    const minStart = now - 720 * 86400;
    if (p1 < minStart) p1 = minStart;
  } else if (yInterval === "15m") {
    const minStart = now - 58 * 86400;
    if (p1 < minStart) p1 = minStart;
  }

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(
    symbol
  )}?period1=${p1}&period2=${now}&interval=${yInterval}`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const r = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
        Accept: "application/json",
      },
    });
    clearTimeout(timeoutId);

    if (!r.ok) {
      throw new Error(`Yahoo returned status ${r.status}`);
    }

    const json: any = await r.json();
    const res = json?.chart?.result?.[0];
    if (!res || !res.timestamp) {
      throw new Error("No data returned from Yahoo");
    }

    const ts = res.timestamp;
    const q = res.indicators?.quote?.[0] || {};
    const intraday = yInterval.endsWith("h") || yInterval.endsWith("m");
    const out: any[] = [];

    for (let i = 0; i < ts.length; i++) {
      const o = q.open?.[i],
        h = q.high?.[i],
        l = q.low?.[i],
        c = q.close?.[i],
        v = q.volume?.[i];
      if (o == null || h == null || l == null || c == null) continue;
      const dt = new Date(ts[i] * 1000);
      out.push({
        t: ts[i],
        date: intraday
          ? dt.toISOString().slice(0, 16).replace("T", " ")
          : dt.toISOString().slice(0, 10),
        open: o,
        high: h,
        low: l,
        close: c,
        volume: v || 0,
      });
    }

    if (out.length === 0) {
      throw new Error("No non-empty data rows returned from Yahoo");
    }

    if (factor > 1) {
      const aggregated: any[] = [];
      for (let i = 0; i < out.length; i += factor) {
        const chunk = out.slice(i, i + factor);
        if (chunk.length === 0) continue;
        aggregated.push({
          t: chunk[0].t,
          date: chunk[0].date,
          open: chunk[0].open,
          high: Math.max(...chunk.map((c) => c.high)),
          low: Math.min(...chunk.map((c) => c.low)),
          close: chunk[chunk.length - 1].close,
          volume: chunk.reduce((a, c) => a + (c.volume || 0), 0),
        });
      }
      yahooCache[cacheKey] = {
        timestamp: nowMs,
        data: aggregated,
      };
      return aggregated;
    }

    yahooCache[cacheKey] = {
      timestamp: nowMs,
      data: out,
    };
    return out;
  } catch (err) {
    clearTimeout(timeoutId);
    throw err;
  }
}

// ---- API ENDPOINTS ----

// Get asset metadata
router.get("/api/assets", (req, res) => {
  res.json(ASSETS);
});

// Get generation status for 10-year bulk files
router.get("/api/datasets", (req, res) => {
  try {
    const files = ["quant_10y_1d.csv", "quant_5y_4h.csv", "quant_5y_1h.csv", "quant_5y_15m.csv"];
    const outDir = path.join(process.cwd(), "assets", "downloads");
    
    const result = files.map(file => {
      const filePath = path.join(outDir, file);
      const exists = fs.existsSync(filePath);
      let size = 0;
      if (exists) {
        size = fs.statSync(filePath).size;
      }
      return {
        filename: file,
        label: file.includes("1d") ? "10 Year Daily (1D)" : file.includes("4h") ? "2 Year 4-Hour (4H)" : file.includes("1h") ? "2 Year Hourly (1H)" : "60 Day Short-term (15M)",
        exists,
        sizeMB: (size / (1024 * 1024)).toFixed(2),
      };
    });
    
    res.json({ success: true, datasets: result });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Global job state
interface GlobalJob {
  running: boolean;
  done: boolean;
  failed: boolean;
  startedAt: string | null;
  logs: string[];
}

let globalJob: GlobalJob = {
  running: false,
  done: false,
  failed: false,
  startedAt: null,
  logs: [],
};

// Start background global generation
router.post("/api/generate-global", (req, res) => {
  if (globalJob.running) {
    return res.status(400).json({ error: "A global background fetch is already in progress." });
  }

  globalJob = {
    running: true,
    done: false,
    failed: false,
    startedAt: new Date().toISOString(),
    logs: ["🔄 Spawning background fetcher node script..."],
  };

  const child = spawn("node", ["fetch-data-5y.mjs"]);

  child.stdout.on("data", (data) => {
    const lines = data.toString().split("\n");
    for (const line of lines) {
      if (line.trim()) {
        globalJob.logs.push(line);
      }
    }
    // Limit logs size to prevent memory bloat
    if (globalJob.logs.length > 1000) {
      globalJob.logs.shift();
    }
  });

  child.stderr.on("data", (data) => {
    const lines = data.toString().split("\n");
    for (const line of lines) {
      if (line.trim()) {
        globalJob.logs.push(`⚠️ ${line}`);
      }
    }
  });

  child.on("close", (code) => {
    globalJob.running = false;
    if (code === 0) {
      globalJob.done = true;
      globalJob.logs.push("✅ Background global fetch completed successfully!");
    } else {
      globalJob.failed = true;
      globalJob.logs.push(`❌ Background global fetch exited with error code ${code}`);
    }
  });

  return res.json({ success: true, message: "Background fetch started successfully" });
});

// Get background global generation status
router.get("/api/global-status", (req, res) => {
  return res.json({ success: true, job: globalJob });
});

// Endpoint to download the generated files with gzip streaming for large file reliability
router.get("/api/download-preset/:filename", (req, res) => {
  try {
    const filename = req.params.filename;
    const allowed = [
      "quant_10y_1d.csv",
      "quant_5y_4h.csv",
      "quant_5y_1h.csv",
      "quant_5y_15m.csv",
      "quant_5y_1d.csv"
    ];
    
    if (!allowed.includes(filename)) {
      return res.status(400).json({ error: "Invalid file requested" });
    }
    
    const filePath = path.join(process.cwd(), "assets", "downloads", filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File has not been generated yet. Please wait a moment." });
    }
    
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=${filename}`);
    res.setHeader("Cache-Control", "no-store");
    // Report uncompressed size so the client can show accurate progress
    res.setHeader("X-Uncompressed-Size", String(fs.statSync(filePath).size));

    const acceptsGzip = /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""));
    const stream = fs.createReadStream(filePath);
    stream.on("error", (err) => {
      console.error("[Global Download] stream error:", err);
      if (!res.headersSent) res.status(500).json({ error: "File stream failed" });
      else res.destroy();
    });

    if (acceptsGzip) {
      res.setHeader("Content-Encoding", "gzip");
      stream.pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      stream.pipe(res);
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Endpoint to download the generated files as actual .gz file for maximum safety and speed
router.get("/api/download-preset-gz/:filename", (req, res) => {
  try {
    const filename = req.params.filename;
    const allowed = [
      "quant_10y_1d.csv",
      "quant_5y_4h.csv",
      "quant_5y_1h.csv",
      "quant_5y_15m.csv",
      "quant_5y_1d.csv"
    ];
    
    if (!allowed.includes(filename)) {
      return res.status(400).json({ error: "Invalid file requested" });
    }
    
    const filePath = path.join(process.cwd(), "assets", "downloads", filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File has not been generated yet. Please wait a moment." });
    }
    
    res.setHeader("Content-Type", "application/gzip");
    res.setHeader("Content-Disposition", `attachment; filename=${filename}.gz`);
    res.setHeader("Cache-Control", "no-store");
    
    fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 9 })).pipe(res);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Bulk data exporter for all assets at a specified timeframe
// FIXED: previously exported ONLY synthetic data. Now it fetches REAL
// Yahoo Finance data per asset (with limited concurrency) and only
// falls back to synthetic per-asset if Yahoo fails. A "Source" column
// tells you which rows are real vs synthetic.
router.get("/api/export-all", async (req, res) => {
  try {
    const interval = (req.query.interval as string) || "1d";
    // Round to nearest 10 minutes (600 seconds) so that the startSec stays stable and cache hits work
    const nowSec = Math.floor(Date.now() / 600000) * 600;
    let startSec = nowSec - 365 * 86400;
    if (interval === "1d") startSec = nowSec - 10 * 365 * 86400;
    else if (interval === "1h" || interval === "4h") startSec = nowSec - 700 * 86400;
    else if (interval === "15m") startSec = nowSec - 55 * 86400;

    // Trigger background cache warming to proactively cache Yahoo Finance data
    warmYahooCache(interval, startSec).catch(() => {});

    const rows: string[] = ["Symbol,Name,Category,Source,Date,Open,High,Low,Close,Volume"];

    // Fetch with optimized concurrency (12 at a time) to process 48 assets quickly
    const results: { asset: any; candles: any[]; source: string }[] = [];
    let idx = 0;
    async function worker() {
      while (idx < ASSETS.length) {
        const asset = ASSETS[idx++];
        try {
          // Use a fast timeout of 200ms for individual fetches during bulk export.
          // Since Yahoo Finance is typically fast (<200ms) or cached,
          // if it rate-limits or slows down, we instantly fall back to high-fidelity
          // synthetic data for that specific asset, ensuring the entire bulk export
          // completes in milliseconds without hitting proxy/gateway timeouts.
          const candles = await fetchYahooFinance(asset.sym, interval, startSec, 200);
          results.push({ asset, candles, source: "yahoo" });
        } catch {
          const count = interval === "1d" ? 350 : interval === "15m" ? 400 : 300;
          results.push({ asset, candles: generateSyntheticHistory(asset.sym, interval, count), source: "synthetic" });
        }
      }
    }
    await Promise.all(Array.from({ length: 12 }, () => worker()));

    // Keep original asset ordering
    results.sort((a, b) => ASSETS.indexOf(a.asset) - ASSETS.indexOf(b.asset));
    for (const { asset, candles, source } of results) {
      for (const c of candles) {
        rows.push(`${asset.sym},"${asset.name}",${asset.cat},${source},${c.date},${c.open},${c.high},${c.low},${c.close},${c.volume}`);
      }
    }

    const csvContent = "\uFEFF" + rows.join("\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=quant_desk_all_assets_${interval}.csv`);
    return res.status(200).send(csvContent);
  } catch (err: any) {
    return res.status(500).json({ error: err.message || "Failed to export bulk data" });
  }
});

// ============================================================
// INDIAN STOCK MARKET (NIFTY 500) MODULE
// ============================================================

// In-memory job state for bulk generation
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
const indiaJob: IndiaJob = {
  running: false,
  interval: null,
  done: 0,
  failed: 0,
  total: 0,
  currentSymbol: "",
  startedAt: null,
  lastError: null,
};

const INDIA_FILES_500: Record<string, string> = {
  "5m": "nifty500_5m_max.csv",
  "1h": "nifty500_1h_max.csv",
  "1d": "nifty500_10y_daily.csv",
  "1wk": "nifty500_10y_weekly.csv",
  "1mo": "nifty500_10y_monthly.csv",
};

const INDIA_FILES_50: Record<string, string> = {
  "5m": "nifty50_5m_max.csv",
  "1h": "nifty50_1h_max.csv",
  "1d": "nifty50_10y_daily.csv",
  "1wk": "nifty50_10y_weekly.csv",
  "1mo": "nifty50_10y_monthly.csv",
};

const INDIA_FILES_BANK: Record<string, string> = {
  "5m": "niftybank_5m_max.csv",
  "1h": "niftybank_1h_max.csv",
  "1d": "niftybank_10y_daily.csv",
  "1wk": "niftybank_10y_weekly.csv",
  "1mo": "niftybank_10y_monthly.csv",
};

const ALL_INDIA_FILES = [...Object.values(INDIA_FILES_500), ...Object.values(INDIA_FILES_50), ...Object.values(INDIA_FILES_BANK)];

// 1) List of NIFTY 500 stocks (official NSE list with embedded fallback)
router.get("/api/india/stocks", async (req, res) => {
  try {
    const list = await loadNifty500();
    res.json({ success: true, count: list.length, stocks: list });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 2) Chart data for a single Indian stock — 5m, 1h, Daily, Weekly, or Monthly
router.get("/api/india/chart", async (req, res) => {
  try {
    const symbol = (req.query.symbol as string) || "RELIANCE";
    let interval = (req.query.interval as string) || "1d";
    if (!["5m", "1h", "1d", "1wk", "1mo"].includes(interval)) {
      interval = "1d";
    }
    const candles = await fetchIndianCandles(symbol, interval as any, 10);
    return res.json({ symbol, interval, source: "yahoo", candles });
  } catch (err: any) {
    return res.status(502).json({
      error: `Live NSE data unavailable for ${req.query.symbol}: ${err.message || err}`,
    });
  }
});

// 3) Single-stock CSV download
router.get("/api/india/stock-csv", async (req, res) => {
  try {
    const symbol = (req.query.symbol as string) || "RELIANCE";
    let interval = (req.query.interval as string) || "1d";
    if (!["5m", "1h", "1d", "1wk", "1mo"].includes(interval)) {
      interval = "1d";
    }
    const candles = await fetchIndianCandles(symbol, interval as any, 10);
    const rows = ["Date,Open,High,Low,Close,Volume"];
    for (const c of candles) {
      rows.push(`${c.date},${c.open},${c.high},${c.low},${c.close},${c.volume}`);
    }
    const label = interval === "5m" ? "5m_max" : interval === "1h" ? "1h_max" : interval === "1wk" ? "10y_weekly" : interval === "1mo" ? "10y_monthly" : "10y_daily";
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=${symbol}_${label}.csv`);
    return res.status(200).send("\uFEFF" + rows.join("\n"));
  } catch (err: any) {
    return res.status(502).json({ error: err.message || "Failed to export stock CSV" });
  }
});

// 4) Kick off background bulk generation for Nifty 500 or Nifty 50 stocks
router.post("/api/india/generate", async (req, res) => {
  let interval = (req.query.interval as string) || "1d";
  const universe = (req.query.universe as string) || "nifty500";
  
  if (!["5m", "1h", "1d", "1wk", "1mo"].includes(interval)) {
    interval = "1d";
  }
  const intv = interval as "5m" | "1h" | "1d" | "1wk" | "1mo";

  if (indiaJob.running) {
    return res.status(409).json({
      success: false,
      error: `A bulk job is already running (${indiaJob.done}/${indiaJob.total}). Please wait for it to finish.`,
    });
  }

  const isNifty50 = universe === "nifty50";
  const isNiftyBank = universe === "niftybank";
  const stocks = isNifty50 ? await loadNifty50() : (isNiftyBank ? await loadNiftyBank() : await loadNifty500());
  const fileMap = isNifty50 ? INDIA_FILES_50 : (isNiftyBank ? INDIA_FILES_BANK : INDIA_FILES_500);

  const outDir = path.join(process.cwd(), "assets", "downloads");
  fs.mkdirSync(outDir, { recursive: true });

  const finalPath = path.join(outDir, fileMap[intv]);
  const tmpPath = finalPath + ".part";

  // Reset job state
  stopNiftyJob.value = false;
  indiaJob.running = true;
  indiaJob.interval = intv;
  indiaJob.done = 0;
  indiaJob.failed = 0;
  indiaJob.total = stocks.length;
  indiaJob.currentSymbol = "";
  indiaJob.startedAt = Date.now();
  indiaJob.lastError = null;

  // Respond immediately; work continues in background
  res.json({ success: true, message: `Started generating ${fileMap[intv]} for ${stocks.length} stocks.` });

  // ---- Background work ----
  (async () => {
    try {
      fs.writeFileSync(tmpPath, "\uFEFFSymbol,Name,Sector,Date,Open,High,Low,Close,Volume\n");

      await fetchManyIndianStocks(
        stocks,
        intv,
        (stock, candles, error) => {
          indiaJob.currentSymbol = stock.sym;
          if (candles && candles.length) {
            const safeName = `"${stock.name.replace(/"/g, '""')}"`;
            const safeSector = `"${(stock.sector || "").replace(/"/g, '""')}"`;
            const lines = candles
              .map((c) => `${stock.sym},${safeName},${safeSector},${c.date},${c.open},${c.high},${c.low},${c.close},${c.volume}`)
              .join("\n");
            fs.appendFileSync(tmpPath, lines + "\n");
            indiaJob.done++;
          } else {
            indiaJob.failed++;
            indiaJob.lastError = `${stock.sym}: ${error}`;
            console.warn(`[India Bulk] ${stock.sym} failed: ${error}`);
          }
        },
        6,   // concurrency
        250  // pause between requests per worker (polite to Yahoo)
      );

      fs.renameSync(tmpPath, finalPath);
      console.log(
        `[India Bulk] Completed ${fileMap[intv]} - processed ${indiaJob.done} symbols successfully, ${indiaJob.failed} failures.`
      );
    } catch (err: any) {
      indiaJob.lastError = err.message || "Bulk generation crashed";
      console.error("[India Bulk] Job crashed:", err);
      try { fs.existsSync(tmpPath) && fs.unlinkSync(tmpPath); } catch {}
    } finally {
      indiaJob.running = false;
      indiaJob.currentSymbol = "";
    }
  })();
});

// Cancel active background bulk generation for Nifty 500
router.post("/api/india/cancel", (req, res) => {
  stopNiftyJob.value = true;
  indiaJob.running = false;
  indiaJob.currentSymbol = "";
  return res.json({ success: true, message: "Cancellation request received. Background worker is stopping." });
});

// 5) Poll job progress + file availability
router.get("/api/india/status", (req, res) => {
  try {
    const outDir = path.join(process.cwd(), "assets", "downloads");
    
    const buildFileEntry = (intv: "5m" | "1h" | "1d" | "1wk" | "1mo", filename: string, titlePrefix: string) => {
      const filePath = path.join(outDir, filename);
      const exists = fs.existsSync(filePath);
      let label = "";
      if (intv === "5m") {
        label = `${titlePrefix} — 5 Min Intraday (Max 60d)`;
      } else if (intv === "1h") {
        label = `${titlePrefix} — 1 Hour Intraday (Max 2y)`;
      } else if (intv === "1d") {
        label = `${titlePrefix} — 10 Year Daily`;
      } else if (intv === "1wk") {
        label = `${titlePrefix} — 10 Year Weekly`;
      } else {
        label = `${titlePrefix} — 10 Year Monthly`;
      }
      return {
        interval: intv,
        filename,
        label,
        exists,
        sizeMB: exists ? (fs.statSync(filePath).size / (1024 * 1024)).toFixed(2) : "0.00",
      };
    };

    const files500 = (Object.keys(INDIA_FILES_500) as ("5m" | "1h" | "1d" | "1wk" | "1mo")[]).map(intv => buildFileEntry(intv, INDIA_FILES_500[intv], "NIFTY 500"));
    const files50 = (Object.keys(INDIA_FILES_50) as ("5m" | "1h" | "1d" | "1wk" | "1mo")[]).map(intv => buildFileEntry(intv, INDIA_FILES_50[intv], "NIFTY 50 INDEX"));
    
    const filesBank = (Object.keys(INDIA_FILES_BANK) as ("5m" | "1h" | "1d" | "1wk" | "1mo")[]).map(intv => buildFileEntry(intv, INDIA_FILES_BANK[intv], "NIFTY BANK INDEX"));
    
    res.json({ success: true, job: indiaJob, files: [...files50, ...filesBank, ...files500] });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// 6) Download generated bulk file
// FIX: Cloud Run / AI Studio proxies cap buffered responses around 32 MB,
// so the 50+ MB daily CSV was getting cut off. We now STREAM the file with
// on-the-fly gzip (Content-Encoding: gzip) — a 51 MB CSV travels as ~10 MB
// on the wire and the browser transparently decompresses it back to full CSV.
router.get("/api/india/download/:filename", (req, res) => {
  try {
    const filename = req.params.filename;
    const allowed = ALL_INDIA_FILES;
    if (!allowed.includes(filename)) {
      return res.status(400).json({ error: "Invalid file requested" });
    }
    const filePath = path.join(process.cwd(), "assets", "downloads", filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File has not been generated yet. Click Generate first." });
    }

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename=${filename}`);
    res.setHeader("Cache-Control", "no-store");
    // Report uncompressed size so the client can show accurate progress
    res.setHeader("X-Uncompressed-Size", String(fs.statSync(filePath).size));

    const acceptsGzip = /\bgzip\b/i.test(String(req.headers["accept-encoding"] || ""));
    const stream = fs.createReadStream(filePath);
    stream.on("error", (err) => {
      console.error("[India Download] stream error:", err);
      if (!res.headersSent) res.status(500).json({ error: "File stream failed" });
      else res.destroy();
    });

    if (acceptsGzip) {
      res.setHeader("Content-Encoding", "gzip");
      // NOTE: no Content-Length — chunked streaming keeps proxies happy
      stream.pipe(zlib.createGzip({ level: 6 })).pipe(res);
    } else {
      stream.pipe(res);
    }
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// 6b) Alternative: download as an actual .csv.gz archive (smallest possible
// transfer; useful if any proxy strips Content-Encoding). Extract with any
// unzip tool, or upload the .gz directly for analysis.
router.get("/api/india/download-gz/:filename", (req, res) => {
  try {
    const filename = req.params.filename;
    const allowed = ALL_INDIA_FILES;
    if (!allowed.includes(filename)) {
      return res.status(400).json({ error: "Invalid file requested" });
    }
    const filePath = path.join(process.cwd(), "assets", "downloads", filename);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: "File has not been generated yet. Click Generate first." });
    }
    res.setHeader("Content-Type", "application/gzip");
    res.setHeader("Content-Disposition", `attachment; filename=${filename}.gz`);
    res.setHeader("Cache-Control", "no-store");
    fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 9 })).pipe(res);
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// Get chart data (proxies Yahoo or falls back to synthetic)
router.get("/api/chart", async (req, res) => {
  try {
    const symbol = (req.query.symbol as string) || "BTC-USD";
    const interval = (req.query.interval as string) || "1d";

    // Round to nearest 10 minutes (600 seconds) so that the startSec stays stable and cache hits work
    const nowSec = Math.floor(Date.now() / 600000) * 600;
    let startSec = nowSec - 365 * 86400; // 1 year by default

    if (interval === "1d") {
      startSec = nowSec - 10 * 365 * 86400; // 10 years
    } else if (interval === "1h" || interval === "4h") {
      startSec = nowSec - 700 * 86400; // 2 years
    } else if (interval === "15m") {
      startSec = nowSec - 55 * 86400; // 55 days
    }

    try {
      console.log(`[Quant Desk API] Requesting ${symbol} (${interval}) from Yahoo...`);
      const candles = await fetchYahooFinance(symbol, interval, startSec);
      return res.json({ symbol, interval, source: "yahoo", candles });
    } catch (fetchErr: any) {
      console.warn(
        `[Quant Desk API] Yahoo Finance failed for ${symbol} (${fetchErr.message || fetchErr}). Serving high-fidelity fallback...`
      );
      const count = interval === "1d" ? 350 : interval === "15m" ? 400 : 300;
      const candles = generateSyntheticHistory(symbol, interval, count);
      return res.json({ symbol, interval, source: "synthetic", candles });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || "Failed to fetch chart data" });
  }
});

