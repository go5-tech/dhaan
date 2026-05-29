import fs from "fs";
import path from "path";
import { config } from "./config.js";

// Cache: symbol → { securityId, exchangeSegment, instrument }
let _index = null;

async function downloadMaster() {
  fs.mkdirSync(path.dirname(config.securities.cacheFile), { recursive: true });
  const res = await fetch(config.securities.masterUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
  });
  if (!res.ok) throw new Error(`Failed to download securities master: ${res.status}`);
  const csv = await res.text();
  fs.writeFileSync(config.securities.cacheFile, csv);
  return csv;
}

function parseCsv(csv) {
  const lines = csv.trim().split("\n");
  const headers = lines[0].split(",").map((h) => h.trim().replace(/"/g, ""));
  const index = {};

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(",").map((c) => c.trim().replace(/"/g, ""));
    const row = Object.fromEntries(headers.map((h, j) => [h, cols[j] ?? ""]));

    // Dhan CSV columns: SEM_EXM_EXCH_ID, SEM_SEGMENT, SEM_SMST_SECURITY_ID,
    //                   SEM_TRADING_SYMBOL, SEM_CUSTOM_SYMBOL, SEM_INSTRUMENT_NAME
    const symbol = (row["SEM_TRADING_SYMBOL"] || row["SEM_CUSTOM_SYMBOL"] || "").toUpperCase();
    const secId = row["SEM_SMST_SECURITY_ID"] || row["SM_SECURITY_ID"] || "";
    const exch = row["SEM_EXM_EXCH_ID"] || "";
    const seg = row["SEM_SEGMENT"] || "";
    const instrument = row["SEM_INSTRUMENT_NAME"] || "";

    if (!symbol || !secId) continue;

    // SEM_SEGMENT is a single char: E=equity, D=derivatives, C=currency, M/X=commodity
    const segMap = { E: "EQ", D: "FNO", C: "CURRENCY", M: "COMM", X: "COMM" };
    const segSuffix = segMap[seg.toUpperCase()] ?? seg;
    let exchangeSegment = `${exch}_${segSuffix}`.toUpperCase();
    // MCX equity-like segment
    if (exchangeSegment === "MCX_EQ") exchangeSegment = "MCX_COMM";

    // Prefer NSE equity for plain symbol lookups
    const key = symbol;
    if (!index[key] || exchangeSegment === "NSE_EQ") {
      index[key] = { securityId: secId, exchangeSegment, instrument };
    }
    // Also store with exchange prefix for explicit lookups
    index[`${exch}:${symbol}`] = { securityId: secId, exchangeSegment, instrument };
  }
  return index;
}

export async function loadSecurities() {
  if (_index) return _index;

  let csv = null;
  const cacheFile = config.securities.cacheFile;
  const maxAge = config.securities.cacheMaxAgeMs;

  if (fs.existsSync(cacheFile)) {
    const age = Date.now() - fs.statSync(cacheFile).mtimeMs;
    if (age < maxAge) {
      csv = fs.readFileSync(cacheFile, "utf8");
    }
  }

  if (!csv) {
    console.log("[securities] Downloading master file...");
    csv = await downloadMaster();
    console.log("[securities] Downloaded.");
  }

  _index = parseCsv(csv);
  console.log(`[securities] Loaded ${Object.keys(_index).length} entries.`);
  return _index;
}

export function lookupSymbol(symbol) {
  if (!_index) throw new Error("Securities not loaded. Call loadSecurities() first.");
  return _index[symbol.toUpperCase()] ?? null;
}

// Try multiple variants: "RELIANCE", "RELIANCE.NS", "NSE:RELIANCE"
export function resolveSymbol(raw) {
  const s = raw.toUpperCase().replace(/\.NS$|\.BO$/, "").replace(/^NSE:|^BSE:/, "");
  return lookupSymbol(s);
}
