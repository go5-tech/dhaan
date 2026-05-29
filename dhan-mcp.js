#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = "https://sandbox.dhan.co/v2";

const server = new McpServer({ name: "dhan", version: "1.0.0" });

function token() {
  const t = process.env.DHAN_ACCESS_TOKEN;
  if (!t) throw new Error("DHAN_ACCESS_TOKEN not set");
  return t;
}

async function api(method, path, body) {
  const res = await fetch(`${BASE_URL}${path}`, {
    method,
    headers: { "access-token": token(), "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`Dhan ${res.status}: ${JSON.stringify(data)}`);
  return data;
}

const text = (data) => ({ content: [{ type: "text", text: JSON.stringify(data, null, 2) }] });

// ─── ORDERS ──────────────────────────────────────────────────────────────────

server.tool("get_orders", "Get all orders for the day", {}, async () => text(await api("GET", "/orders")));

server.tool("get_order_by_id", "Get order by Dhan order ID", {
  order_id: z.string().describe("Dhan order ID"),
}, async ({ order_id }) => text(await api("GET", `/orders/${order_id}`)));

server.tool("get_order_by_correlation_id", "Get order by custom correlation ID", {
  correlation_id: z.string().describe("Custom correlation ID set at order placement"),
}, async ({ correlation_id }) => text(await api("GET", `/orders/external/${correlation_id}`)));

server.tool("place_order", "Place a new order", {
  dhanClientId: z.string().optional(),
  correlationId: z.string().optional().describe("Your custom tracking ID"),
  transactionType: z.enum(["BUY", "SELL"]),
  exchangeSegment: z.enum(["NSE_EQ", "NSE_FNO", "NSE_CURRENCY", "BSE_EQ", "BSE_FNO", "BSE_CURRENCY", "MCX_COMM"]),
  productType: z.enum(["CNC", "INTRADAY", "MARGIN", "MTF", "CO", "BO"]),
  orderType: z.enum(["LIMIT", "MARKET", "STOP_LOSS", "STOP_LOSS_MARKET"]),
  validity: z.enum(["DAY", "IOC"]),
  securityId: z.string().describe("Exchange security ID"),
  quantity: z.number().int(),
  disclosedQuantity: z.number().int().optional().default(0),
  price: z.number().optional().default(0),
  triggerPrice: z.number().optional().default(0),
  afterMarketOrder: z.boolean().optional().default(false),
  amoTime: z.enum(["OPEN", "OPEN_30", "OPEN_60", "PRE_OPEN"]).optional(),
  boProfitValue: z.number().optional(),
  boStopLossValue: z.number().optional(),
}, async (body) => text(await api("POST", "/orders", body)));

server.tool("modify_order", "Modify a pending order", {
  order_id: z.string().describe("Dhan order ID to modify"),
  dhanClientId: z.string().optional(),
  orderId: z.string().optional(),
  orderType: z.enum(["LIMIT", "MARKET", "STOP_LOSS", "STOP_LOSS_MARKET"]),
  legName: z.enum(["ENTRY_LEG", "STOP_LOSS_LEG", "TARGET_LEG", "NA"]).optional(),
  quantity: z.number().int(),
  price: z.number(),
  disclosedQuantity: z.number().int().optional().default(0),
  triggerPrice: z.number().optional().default(0),
  validity: z.enum(["DAY", "IOC"]),
}, async ({ order_id, ...body }) => text(await api("PUT", `/orders/${order_id}`, body)));

server.tool("cancel_order", "Cancel a pending order", {
  order_id: z.string().describe("Dhan order ID to cancel"),
}, async ({ order_id }) => text(await api("DELETE", `/orders/${order_id}`)));

server.tool("place_slice_order", "Place a slice order (auto-split large qty into multiple orders)", {
  dhanClientId: z.string().optional(),
  correlationId: z.string().optional(),
  transactionType: z.enum(["BUY", "SELL"]),
  exchangeSegment: z.enum(["NSE_EQ", "NSE_FNO", "NSE_CURRENCY", "BSE_EQ", "BSE_FNO", "BSE_CURRENCY", "MCX_COMM"]),
  productType: z.enum(["CNC", "INTRADAY", "MARGIN", "MTF", "CO", "BO"]),
  orderType: z.enum(["LIMIT", "MARKET", "STOP_LOSS", "STOP_LOSS_MARKET"]),
  validity: z.enum(["DAY", "IOC"]),
  securityId: z.string(),
  quantity: z.number().int(),
  disclosedQuantity: z.number().int().optional().default(0),
  price: z.number().optional().default(0),
  triggerPrice: z.number().optional().default(0),
  afterMarketOrder: z.boolean().optional().default(false),
  amoTime: z.enum(["OPEN", "OPEN_30", "OPEN_60", "PRE_OPEN"]).optional(),
  boProfitValue: z.number().optional(),
  boStopLossValue: z.number().optional(),
}, async (body) => text(await api("POST", "/orders/slicing", body)));

// ─── TRADES ──────────────────────────────────────────────────────────────────

server.tool("get_all_trades", "Get all trades executed today", {}, async () => text(await api("GET", "/trades")));

server.tool("get_trade_by_order_id", "Get trades for a specific order (handles partial fills)", {
  order_id: z.string(),
}, async ({ order_id }) => text(await api("GET", `/trades/${order_id}`)));

server.tool("get_trade_history", "Get paginated trade history between two dates", {
  from_date: z.string().describe("yyyy-MM-dd"),
  to_date: z.string().describe("yyyy-MM-dd"),
  page_number: z.number().int().min(0).default(0),
}, async ({ from_date, to_date, page_number }) => text(await api("GET", `/trades/${from_date}/${to_date}/${page_number}`)));

// ─── FOREVER ORDERS ──────────────────────────────────────────────────────────

server.tool("get_forever_orders", "Get all forever (GTT) orders", {}, async () => text(await api("GET", "/forever/orders")));

server.tool("place_forever_order", "Place a GTT / forever order", {
  dhanClientId: z.string().optional(),
  correlationId: z.string().optional(),
  orderFlag: z.enum(["SINGLE", "OCO"]),
  transactionType: z.enum(["BUY", "SELL"]),
  exchangeSegment: z.enum(["NSE_EQ", "NSE_FNO", "BSE_EQ", "BSE_FNO"]),
  productType: z.enum(["CNC", "MTF", "MARGIN"]),
  orderType: z.enum(["LIMIT", "MARKET"]),
  validity: z.string().optional(),
  securityId: z.string(),
  quantity: z.number().int(),
  disclosedQuantity: z.number().int().optional().default(0),
  price: z.number(),
  triggerPrice: z.number(),
  price1: z.number().optional().describe("OCO second leg price"),
  triggerPrice1: z.number().optional().describe("OCO second leg trigger"),
  quantity1: z.number().int().optional().describe("OCO second leg qty"),
}, async (body) => text(await api("POST", "/forever/orders", body)));

server.tool("modify_forever_order", "Modify a pending forever order", {
  order_id: z.string(),
  dhanClientId: z.string().optional(),
  orderId: z.string().optional(),
  orderFlag: z.enum(["SINGLE", "OCO"]).optional(),
  orderType: z.enum(["LIMIT", "MARKET"]),
  legName: z.enum(["TARGET_LEG", "STOP_LOSS_LEG"]).optional(),
  quantity: z.number().int(),
  price: z.number(),
  disclosedQuantity: z.number().int().optional().default(0),
  triggerPrice: z.number(),
  validity: z.string().optional(),
}, async ({ order_id, ...body }) => text(await api("PUT", `/forever/orders/${order_id}`, body)));

server.tool("cancel_forever_order", "Cancel a forever/GTT order", {
  order_id: z.string(),
}, async ({ order_id }) => text(await api("DELETE", `/forever/orders/${order_id}`)));

// ─── PORTFOLIO ───────────────────────────────────────────────────────────────

server.tool("get_holdings", "Get current equity holdings", {}, async () => text(await api("GET", "/holdings")));

server.tool("get_positions", "Get current open positions (intraday + carry forward)", {}, async () => text(await api("GET", "/positions")));

server.tool("convert_position", "Convert position product type (e.g. INTRADAY → CNC)", {
  dhanClientId: z.string().optional(),
  fromProductType: z.enum(["CNC", "INTRADAY", "MARGIN", "MTF", "CO", "BO"]),
  exchangeSegment: z.enum(["NSE_EQ", "NSE_FNO", "NSE_CURRENCY", "BSE_EQ", "BSE_FNO", "BSE_CURRENCY", "MCX_COMM"]),
  positionType: z.enum(["LONG", "SHORT", "CLOSED"]),
  securityId: z.string(),
  convertQty: z.number().int(),
  toProductType: z.enum(["CNC", "INTRADAY", "MARGIN", "MTF", "CO", "BO"]),
}, async (body) => text(await api("POST", "/positions/convert", body)));

// ─── FUNDS ───────────────────────────────────────────────────────────────────

server.tool("get_fund_limit", "Get available fund/margin details", {}, async () => text(await api("GET", "/fundlimit")));

server.tool("calculate_margin", "Calculate required margin for a trade before placing", {
  dhanClientId: z.string().optional(),
  exchangeSegment: z.enum(["NSE_EQ", "NSE_FNO", "NSE_CURRENCY", "BSE_EQ", "BSE_FNO", "BSE_CURRENCY", "MCX_COMM"]),
  transactionType: z.enum(["BUY", "SELL"]),
  quantity: z.number().int(),
  productType: z.enum(["CNC", "INTRADAY", "MARGIN", "MTF", "CO", "BO"]),
  securityId: z.string(),
  price: z.number(),
  triggerPrice: z.number().optional().default(0),
}, async (body) => text(await api("POST", "/margincalculator", body)));

// ─── DATA ─────────────────────────────────────────────────────────────────────

server.tool("get_historical_candles", "Get daily OHLCV candles for a security", {
  securityId: z.string(),
  exchangeSegment: z.enum(["NSE_EQ", "NSE_FNO", "NSE_CURRENCY", "BSE_EQ", "BSE_FNO", "BSE_CURRENCY", "MCX_COMM", "IDX_I"]),
  instrument: z.enum(["INDEX", "FUTIDX", "OPTIDX", "EQUITY", "FUTSTK", "OPTSTK", "FUTCOM", "OPTFUT", "FUTCUR", "OPTCUR"]),
  fromDate: z.string().describe("yyyy-MM-dd"),
  toDate: z.string().describe("yyyy-MM-dd"),
  expiryCode: z.number().int().optional().default(0).describe("0=current, 1=next, 2=far (F&O only)"),
}, async (body) => text(await api("POST", "/charts/historical", body)));

server.tool("get_intraday_candles", "Get intraday OHLCV candles for a security", {
  securityId: z.string(),
  exchangeSegment: z.enum(["NSE_EQ", "NSE_FNO", "NSE_CURRENCY", "BSE_EQ", "BSE_FNO", "BSE_CURRENCY", "MCX_COMM", "IDX_I"]),
  instrument: z.enum(["INDEX", "FUTIDX", "OPTIDX", "EQUITY", "FUTSTK", "OPTSTK", "FUTCOM", "OPTFUT", "FUTCUR", "OPTCUR"]),
  interval: z.enum(["1", "5", "15", "25", "60"]).describe("Candle interval in minutes"),
  fromDate: z.string().describe("yyyy-MM-dd"),
  toDate: z.string().describe("yyyy-MM-dd"),
}, async (body) => text(await api("POST", "/charts/intraday", body)));

// ─── EDIS ─────────────────────────────────────────────────────────────────────

server.tool("generate_edis_tpin", "Generate EDIS T-PIN for delivery sell authorization", {}, async () => text(await api("GET", "/edis/tpin")));

server.tool("generate_edis_form", "Generate EDIS form for a single ISIN", {
  isin: z.string(),
  qty: z.number().int(),
  exchange: z.enum(["NSE", "BSE", "MCX", "ALL"]),
  segment: z.enum(["EQ", "COMM", "FNO", "CURR"]),
  bulk: z.boolean(),
}, async (body) => text(await api("POST", "/edis/form", body)));

server.tool("generate_edis_bulk_form", "Generate EDIS form for multiple ISINs", {
  isin: z.array(z.string()).describe("Array of ISINs"),
  exchange: z.enum(["NSE", "BSE", "MCX", "ALL"]),
  segment: z.enum(["EQ", "COMM", "FNO", "CURR"]),
}, async (body) => text(await api("POST", "/edis/bulkform", body)));

server.tool("get_edis_authorized_qty", "Get EDIS authorized quantity for an ISIN", {
  isin: z.string(),
}, async ({ isin }) => text(await api("GET", `/edis/inquire/${isin}`)));

// ─── STATEMENTS ───────────────────────────────────────────────────────────────

server.tool("get_ledger", "Get account ledger report between two dates", {
  from_date: z.string().describe("yyyy-MM-dd"),
  to_date: z.string().describe("yyyy-MM-dd"),
}, async ({ from_date, to_date }) => text(await api("GET", `/ledger?from-date=${from_date}&to-date=${to_date}`)));

// ─── CONTROL ──────────────────────────────────────────────────────────────────

server.tool("set_kill_switch", "Enable or disable trading kill switch (blocks all orders when ON)", {
  status: z.enum(["ACTIVATE", "DEACTIVATE"]).describe("ACTIVATE=block all trading, DEACTIVATE=resume"),
}, async ({ status }) => text(await api("POST", `/killswitch?killSwitchStatus=${status}`)));

// ─────────────────────────────────────────────────────────────────────────────

const transport = new StdioServerTransport();
await server.connect(transport);
