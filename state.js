import fs from "fs";
import path from "path";
import { config } from "./config.js";

const stateFile = config.state.file;

const defaultState = () => ({
  seenNewsIds: [],       // deduplicate processed news
  openTrades: {},        // orderId → { ticker, securityId, side, entry, sl, target, openedAt }
  tickerCooldowns: {},   // ticker → timestamp last traded
  tradesToday: 0,
  lastResetDate: new Date().toDateString(),
});

let _state = null;

function load() {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    if (fs.existsSync(stateFile)) {
      _state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    }
  } catch {}
  if (!_state) _state = defaultState();
  resetDailyIfNeeded();
  return _state;
}

function save() {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(_state, null, 2));
}

function resetDailyIfNeeded() {
  const today = new Date().toDateString();
  if (_state.lastResetDate !== today) {
    _state.tradesToday = 0;
    _state.lastResetDate = today;
    save();
  }
}

export function getState() {
  if (!_state) load();
  resetDailyIfNeeded();
  return _state;
}

export function markNewsSeen(id) {
  const s = getState();
  if (!s.seenNewsIds.includes(id)) {
    s.seenNewsIds.push(id);
    if (s.seenNewsIds.length > 1000) s.seenNewsIds = s.seenNewsIds.slice(-500);
    save();
  }
}

export function isNewsSeen(id) {
  return getState().seenNewsIds.includes(id);
}

export function addOpenTrade(orderId, trade) {
  const s = getState();
  s.openTrades[orderId] = { ...trade, openedAt: Date.now() };
  s.tradesToday++;
  s.tickerCooldowns[trade.ticker] = Date.now();
  save();
}

export function removeOpenTrade(orderId) {
  const s = getState();
  delete s.openTrades[orderId];
  save();
}

export function getOpenTrades() {
  return getState().openTrades;
}

export function isTickerOnCooldown(ticker) {
  const s = getState();
  const last = s.tickerCooldowns[ticker];
  if (!last) return false;
  return Date.now() - last < config.risk.tickerCooldownMs;
}

export function openTradeCount() {
  return Object.keys(getState().openTrades).length;
}

export function tradesToday() {
  return getState().tradesToday;
}
