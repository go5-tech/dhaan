#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const BASE_URL = "https://sandbox.dhan.co/v2";

const server = new McpServer({
  name: "dhan-trades",
  version: "1.0.0",
});

function getAccessToken() {
  const token = process.env.DHAN_ACCESS_TOKEN;
  if (!token) throw new Error("DHAN_ACCESS_TOKEN environment variable is not set");
  return token;
}

async function dhanGet(path) {
  const res = await fetch(`${BASE_URL}${path}`, {
    headers: {
      "access-token": getAccessToken(),
      "Content-Type": "application/json",
    },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Dhan API error ${res.status}: ${JSON.stringify(body)}`);
  return body;
}

// Tool: get all trades for today
server.tool(
  "get_all_trades",
  "Retrieve all trades executed today",
  {},
  async () => {
    const data = await dhanGet("/trades");
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  }
);

// Tool: get trade by order ID
server.tool(
  "get_trade_by_order_id",
  "Retrieve all trades for a specific order ID (handles partial fills, bracket/cover orders)",
  { order_id: z.string().describe("The Dhan order ID") },
  async ({ order_id }) => {
    const data = await dhanGet(`/trades/${order_id}`);
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  }
);

// Tool: get trade history by date range
server.tool(
  "get_trade_history",
  "Retrieve historical trades between two dates (paginated)",
  {
    from_date: z.string().describe("Start date in yyyy-MM-dd format"),
    to_date: z.string().describe("End date in yyyy-MM-dd format"),
    page_number: z.number().int().min(0).default(0).describe("Page number (0-indexed, default 0)"),
  },
  async ({ from_date, to_date, page_number }) => {
    const data = await dhanGet(`/trades/${from_date}/${to_date}/${page_number}`);
    return {
      content: [{ type: "text", text: JSON.stringify(data, null, 2) }],
    };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
