#!/usr/bin/env node
// Fetches new (unseen) news items and writes them to cache/pending-news.json
// Claude Code reads this file, analyzes, and decides trades.

import fs from "fs";
import { pollNews } from "./news.js";

fs.mkdirSync("./cache", { recursive: true });

const items = await pollNews();

if (items.length === 0) {
  process.stdout.write("NO_NEW_NEWS");
} else {
  // Append to pending queue
  const queueFile = "./cache/pending-news.json";
  let queue = [];
  if (fs.existsSync(queueFile)) {
    try { queue = JSON.parse(fs.readFileSync(queueFile, "utf8")); } catch {}
  }
  queue.push(...items);
  fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
  process.stdout.write(`NEW:${items.length}`);
}
