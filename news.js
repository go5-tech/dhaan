import { config } from "./config.js";
import { isNewsSeen, markNewsSeen } from "./state.js";

// ── NSE Corporate Announcements ──────────────────────────────────────────────

async function fetchNseAnnouncements(source) {
  const res = await fetch(source.url, {
    headers: {
      "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
      "Accept": "application/json",
      "Referer": "https://www.nseindia.com/",
    },
  });
  if (!res.ok) throw new Error(`NSE fetch failed: ${res.status}`);
  const data = await res.json();

  const items = Array.isArray(data) ? data : (data.data ?? []);
  return items.slice(0, 20).map((item) => ({
    id: `nse_${item.symbol}_${item.an_dt ?? item.exchdisstime ?? Date.now()}`,
    source: "nse",
    ticker: item.symbol ?? "",
    headline: item.subject ?? item.desc ?? "",
    body: item.attchmntText ?? item.attchmntFile ?? "",
    publishedAt: item.an_dt ?? item.exchdisstime ?? new Date().toISOString(),
    raw: item,
  }));
}

// ── RSS Feed ──────────────────────────────────────────────────────────────────

function parseRss(xml) {
  const items = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/g;
  let match;
  while ((match = itemRe.exec(xml)) !== null) {
    const block = match[1];
    const get = (tag) => {
      const m = block.match(new RegExp(`<${tag}[^>]*><!\\[CDATA\\[([\\s\\S]*?)\\]\\]><\\/${tag}>|<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`));
      return m ? (m[1] ?? m[2] ?? "").trim() : "";
    };
    const title = get("title");
    const desc = get("description");
    const link = get("link");
    const pubDate = get("pubDate");
    const guid = get("guid") || link;
    if (title) {
      items.push({ title, desc, link, pubDate, guid });
    }
  }
  return items;
}

async function fetchRss(source) {
  const res = await fetch(source.url, {
    headers: { "User-Agent": "Mozilla/5.0", "Accept": "application/rss+xml, application/xml, text/xml" },
  });
  if (!res.ok) throw new Error(`RSS fetch failed (${source.id}): ${res.status}`);
  const xml = await res.text();
  const items = parseRss(xml);
  return items.map((item) => ({
    id: `rss_${source.id}_${Buffer.from(item.guid).toString("base64").slice(0, 20)}`,
    source: source.id,
    ticker: "",  // extracted later by sentiment analysis
    headline: item.title,
    body: item.desc.replace(/<[^>]+>/g, "").slice(0, 500),
    publishedAt: item.pubDate,
    url: item.link,
    raw: item,
  }));
}

// ── Main poll ─────────────────────────────────────────────────────────────────

export async function pollNews() {
  const newItems = [];

  for (const source of config.news.sources) {
    try {
      let items = [];
      if (source.type === "nse_api") {
        items = await fetchNseAnnouncements(source);
      } else if (source.type === "rss") {
        items = await fetchRss(source);
      }

      for (const item of items) {
        if (!isNewsSeen(item.id)) {
          newItems.push(item);
          markNewsSeen(item.id);
        }
      }
    } catch (err) {
      console.warn(`[news] ${source.id} error: ${err.message}`);
    }
  }

  return newItems;
}
