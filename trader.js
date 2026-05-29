import { config } from "./config.js";

const BASE = config.dhan.baseUrl;

function headers() {
  return {
    "access-token": config.dhan.accessToken,
    "Content-Type": "application/json",
  };
}

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: headers(),
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Dhan ${method} ${path} → ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

export async function getFundLimit() {
  return call("GET", "/fundlimit");
}

export async function getPositions() {
  return call("GET", "/positions");
}

export async function getOrders() {
  return call("GET", "/orders");
}

// Returns available capital in INR
export async function availableCapital() {
  const funds = await getFundLimit();
  return Number(funds.availabelBalance ?? funds.availableBalance ?? funds.net ?? 0);
}

// Place a market/limit order, returns orderId
export async function placeOrder({ securityId, exchangeSegment, transactionType, quantity, price }) {
  const isMarket = !price || price === 0;
  const body = {
    dhanClientId: config.dhan.clientId,
    transactionType,
    exchangeSegment,
    productType: "INTRADAY",
    orderType: isMarket ? "MARKET" : "LIMIT",
    validity: "DAY",
    securityId,
    quantity,
    price: isMarket ? 0 : price,
    disclosedQuantity: 0,
    triggerPrice: 0,
    afterMarketOrder: false,
  };
  const res = await call("POST", "/orders", body);
  return res.orderId ?? res.order_id ?? res.data?.orderId;
}

// Place a GTT forever order for stop-loss or target
export async function placeGttOrder({ securityId, exchangeSegment, transactionType, quantity, price, triggerPrice }) {
  const body = {
    dhanClientId: config.dhan.clientId,
    orderFlag: "SINGLE",
    transactionType,
    exchangeSegment,
    productType: "CNC",
    orderType: "LIMIT",
    securityId,
    quantity,
    price,
    triggerPrice,
    disclosedQuantity: 0,
  };
  const res = await call("POST", "/forever/orders", body);
  return res.orderId ?? res.order_id ?? res.data?.orderId;
}

export async function cancelOrder(orderId) {
  return call("DELETE", `/orders/${orderId}`);
}

export async function cancelGttOrder(orderId) {
  return call("DELETE", `/forever/orders/${orderId}`);
}

export async function getOrderStatus(orderId) {
  return call("GET", `/orders/${orderId}`);
}

// Get last traded price for a security via intraday candle (last candle close)
export async function getLtp(securityId, exchangeSegment, instrument = "EQUITY") {
  const today = new Date().toISOString().split("T")[0];
  try {
    const res = await call("POST", "/charts/intraday", {
      securityId,
      exchangeSegment,
      instrument,
      interval: "1",
      fromDate: today,
      toDate: today,
    });
    const candles = res.data ?? res;
    if (Array.isArray(candles) && candles.length > 0) {
      const last = candles[candles.length - 1];
      return Number(last[4] ?? last.close ?? 0); // OHLCV: index 4 = close
    }
  } catch {}
  return 0;
}
