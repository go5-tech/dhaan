#!/usr/bin/env node
import { config } from "./config.js";
import { loadSecurities, resolveSymbol } from "./securities.js";
import { pollNews } from "./news.js";
import { analyzeSentiment } from "./sentiment.js";
import {
  availableCapital, getLtp, placeOrder, placeGttOrder,
  cancelOrder, cancelGttOrder, getOrderStatus,
} from "./trader.js";
import {
  addOpenTrade, removeOpenTrade, getOpenTrades,
  isTickerOnCooldown, openTradeCount, tradesToday,
} from "./state.js";

// ── Helpers ───────────────────────────────────────────────────────────────────

function isMarketOpen() {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: config.session.timezone }));
  const day = now.getDay(); // 0=Sun, 6=Sat
  if (day === 0 || day === 6) return false;
  const h = now.getHours(), m = now.getMinutes();
  const { startHour, startMinute, endHour, endMinute } = config.session;
  const start = startHour * 60 + startMinute;
  const end = endHour * 60 + endMinute;
  const cur = h * 60 + m;
  return cur >= start && cur <= end;
}

function calcQty(capital, ltp, confidence) {
  let pct = config.risk.capitalPerTradePct;
  if (confidence >= 0.90) pct = config.risk.capitalPerTradePctHigh;
  else if (confidence >= 0.80) pct = config.risk.capitalPerTradePctMed;
  return Math.max(1, Math.floor((capital * pct) / ltp));
}

function round2(n) { return Math.round(n * 100) / 100; }

// ── Trade execution ───────────────────────────────────────────────────────────

async function executeTrade(ticker, signal, security) {
  const { securityId, exchangeSegment } = security;
  const isBuy = signal.action === "BUY";
  const transactionType = isBuy ? "BUY" : "SELL";
  const exitType = isBuy ? "SELL" : "BUY";

  // Get current price
  const ltp = await getLtp(securityId, exchangeSegment);
  if (ltp === 0) {
    console.log(`[bot] ⚠ Could not get LTP for ${ticker}, skipping`);
    return;
  }

  // Calculate position size
  const capital = await availableCapital();
  const qty = calcQty(capital, ltp, signal.confidence);

  const sl = round2(isBuy
    ? ltp * (1 - config.risk.stopLossPct)
    : ltp * (1 + config.risk.stopLossPct));
  const target = round2(isBuy
    ? ltp * (1 + config.risk.targetPct)
    : ltp * (1 - config.risk.targetPct));

  console.log(`[bot] 📈 ${transactionType} ${qty}x ${ticker} @ ~${ltp} | SL ${sl} | Target ${target}`);
  console.log(`[bot]    Reason: ${signal.reasoning}`);

  // Place entry order
  let orderId;
  try {
    orderId = await placeOrder({ securityId, exchangeSegment, transactionType, quantity: qty, price: 0 });
    console.log(`[bot] ✅ Entry order placed: ${orderId}`);
  } catch (err) {
    console.error(`[bot] ❌ Entry order failed: ${err.message}`);
    return;
  }

  // Place GTT stop-loss
  let slOrderId;
  try {
    slOrderId = await placeGttOrder({
      securityId, exchangeSegment,
      transactionType: exitType,
      quantity: qty,
      price: sl,
      triggerPrice: sl,
    });
    console.log(`[bot] 🛡 Stop-loss GTT placed: ${slOrderId}`);
  } catch (err) {
    console.warn(`[bot] ⚠ GTT SL failed: ${err.message}`);
  }

  // Place GTT target
  let tgtOrderId;
  try {
    tgtOrderId = await placeGttOrder({
      securityId, exchangeSegment,
      transactionType: exitType,
      quantity: qty,
      price: target,
      triggerPrice: target,
    });
    console.log(`[bot] 🎯 Target GTT placed: ${tgtOrderId}`);
  } catch (err) {
    console.warn(`[bot] ⚠ GTT target failed: ${err.message}`);
  }

  addOpenTrade(orderId, {
    ticker, securityId, exchangeSegment,
    side: transactionType, entry: ltp, sl, target, qty,
    slOrderId, tgtOrderId,
  });
}

// ── Monitor open trades ───────────────────────────────────────────────────────

async function monitorTrades() {
  const trades = getOpenTrades();
  for (const [orderId, trade] of Object.entries(trades)) {
    try {
      const status = await getOrderStatus(orderId);
      const s = (status.orderStatus ?? status.status ?? "").toUpperCase();

      if (["TRADED", "FILLED", "COMPLETE", "COMPLETED"].includes(s)) {
        // Check if SL or target GTT triggered
        const ltp = await getLtp(trade.securityId, trade.exchangeSegment);
        const hitSl = trade.side === "BUY" ? ltp <= trade.sl : ltp >= trade.sl;
        const hitTarget = trade.side === "BUY" ? ltp >= trade.target : ltp <= trade.target;

        if (hitSl || hitTarget) {
          const reason = hitTarget ? "🎯 target" : "🛡 stop-loss";
          console.log(`[bot] ${reason} hit for ${trade.ticker} (${orderId})`);
          // Cancel the opposite GTT
          if (hitTarget && trade.slOrderId) await cancelGttOrder(trade.slOrderId).catch(() => {});
          if (hitSl && trade.tgtOrderId) await cancelGttOrder(trade.tgtOrderId).catch(() => {});
          removeOpenTrade(orderId);
        }
      } else if (["CANCELLED", "REJECTED", "EXPIRED"].includes(s)) {
        console.log(`[bot] Order ${orderId} (${trade.ticker}) ${s} — removing`);
        if (trade.slOrderId) await cancelGttOrder(trade.slOrderId).catch(() => {});
        if (trade.tgtOrderId) await cancelGttOrder(trade.tgtOrderId).catch(() => {});
        removeOpenTrade(orderId);
      }
    } catch (err) {
      console.warn(`[bot] Monitor error for ${orderId}: ${err.message}`);
    }
  }
}

// ── EOD close all positions ───────────────────────────────────────────────────

async function closeAllPositions() {
  const trades = getOpenTrades();
  for (const [orderId, trade] of Object.entries(trades)) {
    console.log(`[bot] ⏰ EOD close: ${trade.ticker}`);
    try {
      await cancelOrder(orderId).catch(() => {});
      if (trade.slOrderId) await cancelGttOrder(trade.slOrderId).catch(() => {});
      if (trade.tgtOrderId) await cancelGttOrder(trade.tgtOrderId).catch(() => {});
    } catch (err) {
      console.warn(`[bot] EOD close error: ${err.message}`);
    }
    removeOpenTrade(orderId);
  }
}

// ── News processing ───────────────────────────────────────────────────────────

async function processNews(items) {
  for (const item of items) {
    console.log(`\n[bot] 📰 ${item.source}: ${item.headline}`);

    // Analyze sentiment
    let signal;
    try {
      signal = await analyzeSentiment(item);
    } catch (err) {
      console.warn(`[bot] Sentiment error: ${err.message}`);
      continue;
    }

    console.log(`[bot]    → ${signal.action} | conf=${signal.confidence.toFixed(2)} | tickers=${signal.tickers.join(",") || "none"}`);

    if (signal.action === "HOLD" || signal.confidence < config.risk.minConfidence) continue;

    // Circuit breakers
    if (tradesToday() >= config.risk.maxTradesPerDay) {
      console.log("[bot] 🔴 Max trades/day reached, skipping");
      continue;
    }
    if (openTradeCount() >= config.risk.maxPositions) {
      console.log("[bot] 🔴 Max positions reached, skipping");
      continue;
    }

    // Determine tickers: from NSE announcement use item.ticker, else from signal
    const rawTickers = item.ticker ? [item.ticker, ...signal.tickers] : signal.tickers;
    const tickers = [...new Set(rawTickers.filter(Boolean))];

    for (const ticker of tickers) {
      if (isTickerOnCooldown(ticker)) {
        console.log(`[bot] ⏳ ${ticker} on cooldown`);
        continue;
      }

      const security = resolveSymbol(ticker);
      if (!security) {
        console.log(`[bot] ❓ Unknown symbol: ${ticker}`);
        continue;
      }

      await executeTrade(ticker, signal, security);
      break; // one trade per news item
    }
  }
}

// ── Main loop ─────────────────────────────────────────────────────────────────

async function run() {
  console.log("[bot] 🚀 Dhan News Trading Bot starting...");
  console.log(`[bot] Environment: ${config.dhan.baseUrl}`);

  await loadSecurities();

  const { pollIntervalMs } = config.news;
  let lastEodClose = "";

  while (true) {
    const now = new Date();
    const dateStr = now.toDateString();

    // EOD close: after market, close all if not already done today
    if (!isMarketOpen()) {
      if (lastEodClose !== dateStr && Object.keys(getOpenTrades()).length > 0) {
        console.log("[bot] 🔔 Market closed — running EOD close");
        await closeAllPositions();
        lastEodClose = dateStr;
      }
      await sleep(60_000);
      continue;
    }

    // Monitor existing trades
    await monitorTrades();

    // Poll and process news
    try {
      const items = await pollNews();
      if (items.length > 0) {
        console.log(`[bot] 📡 ${items.length} new item(s)`);
        await processNews(items);
      } else {
        process.stdout.write(".");
      }
    } catch (err) {
      console.error(`[bot] Poll error: ${err.message}`);
    }

    await sleep(pollIntervalMs);
  }
}

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

run().catch((err) => {
  console.error("[bot] Fatal:", err);
  process.exit(1);
});
