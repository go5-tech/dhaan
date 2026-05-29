import Anthropic from "@anthropic-ai/sdk";
import { config } from "./config.js";

const client = new Anthropic({ apiKey: config.anthropic.apiKey });

const SYSTEM = `You are a financial news analyst for Indian equity markets.
Given a news headline and body, extract a trading signal.

Respond with ONLY a JSON object — no markdown, no explanation:
{
  "sentiment": "BULLISH" | "BEARISH" | "NEUTRAL",
  "confidence": 0.0–1.0,
  "action": "BUY" | "SELL" | "HOLD",
  "tickers": ["NSE_SYMBOL", ...],
  "reasoning": "one line"
}

Rules:
- tickers must be NSE trading symbols (e.g. RELIANCE, TCS, INFY). Empty array if unclear.
- confidence above 0.7 only for very clear, direct, company-specific news.
- Use HOLD for macro/sector news without a clear winner.
- Earnings beat/guidance raise → BULLISH. Miss/warning → BEARISH.
- Merger target → BULLISH. Regulatory action/fraud → BEARISH.
- Interest rate cut → BULLISH for rate-sensitive (banks, realty, auto). Hike → BEARISH.`;

export async function analyzeSentiment(newsItem) {
  const prompt = `Headline: ${newsItem.headline}\nBody: ${newsItem.body ?? ""}`.slice(0, 1500);

  const msg = await client.messages.create({
    model: config.anthropic.model,
    max_tokens: 256,
    system: SYSTEM,
    messages: [{ role: "user", content: prompt }],
  });

  const text = msg.content[0]?.text ?? "{}";
  try {
    const result = JSON.parse(text.match(/\{[\s\S]*\}/)?.[0] ?? "{}");
    return {
      sentiment: result.sentiment ?? "NEUTRAL",
      confidence: Number(result.confidence ?? 0),
      action: result.action ?? "HOLD",
      tickers: Array.isArray(result.tickers) ? result.tickers : [],
      reasoning: result.reasoning ?? "",
    };
  } catch {
    return { sentiment: "NEUTRAL", confidence: 0, action: "HOLD", tickers: [], reasoning: "parse error" };
  }
}
