#!/usr/bin/env node
// Called by Claude Code after processing pending news to clear the queue
import fs from "fs";
fs.writeFileSync("./cache/pending-news.json", "[]");
console.log("Queue cleared.");
