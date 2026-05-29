export const config = {
  // ── Dhan ────────────────────────────────────────────────────────────────────
  dhan: {
    baseUrl: "https://sandbox.dhan.co/v2",
    accessToken: process.env.DHAN_ACCESS_TOKEN,
    clientId: process.env.DHAN_CLIENT_ID ?? "",
  },

  // ── Anthropic ────────────────────────────────────────────────────────────────
  anthropic: {
    apiKey: process.env.ANTHROPIC_API_KEY,
    model: "claude-haiku-4-5-20251001", // fast + cheap for high-frequency analysis
  },

  // ── Risk management ─────────────────────────────────────────────────────────
  risk: {
    maxPositions: 3,            // max concurrent bot-opened positions
    // Adaptive sizing by confidence — higher conviction = bigger bet
    capitalPerTradePct: 0.05,   // base 5% (conf 0.70–0.79) → ₹100 on ₹2000
    capitalPerTradePctMed: 0.10, // 10% for conf 0.80–0.89 → ₹200
    capitalPerTradePctHigh: 0.15, // 15% for conf ≥ 0.90 → ₹300
    stopLossPct: 0.015,         // 1.5% stop loss from entry
    targetPct: 0.03,            // 3% target from entry (2:1 R:R)
    minConfidence: 0.70,        // minimum Claude confidence to trade
    tickerCooldownMs: 30 * 60 * 1000, // 30 min cooldown per ticker after a trade
    maxTradesPerDay: 10,        // circuit breaker: stop after N trades/day
  },

  // ── Trading session (IST) ───────────────────────────────────────────────────
  session: {
    startHour: 9,
    startMinute: 15,
    endHour: 15,
    endMinute: 15,
    timezone: "Asia/Kolkata",
  },

  // ── News sources ─────────────────────────────────────────────────────────────
  news: {
    pollIntervalMs: 60 * 1000, // poll every 60s
    sources: [
      {
        id: "nse_announcements",
        url: "https://www.nseindia.com/api/corporate-announcements?index=equities",
        type: "nse_api",
      },
      {
        id: "et_markets",
        url: "https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms",
        type: "rss",
      },
      {
        id: "et_earnings",
        url: "https://economictimes.indiatimes.com/markets/earnings/rssfeeds/2146842.cms",
        type: "rss",
      },
    ],
  },

  // ── Securities master ────────────────────────────────────────────────────────
  securities: {
    masterUrl: "https://images.dhan.co/api-data/api-scrip-master.csv",
    cacheFile: "./cache/securities.csv",
    cacheMaxAgeMs: 24 * 60 * 60 * 1000, // refresh daily
  },

  // ── State persistence ────────────────────────────────────────────────────────
  state: {
    file: "./cache/state.json",
  },
};
