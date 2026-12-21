// Pubinator: build the "Pub rankings" page.
//
// Run by the GitHub workflow after the wheel page is built:
//     node rankings.mjs totals.csv history.csv site
//
// Reads the gatekeeper's totals (votes and ratings per pub, no personal data)
// and the draw history, puts them into rankings.html (the template next to
// this script), and writes site/rankings.html.

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const [totalsPath = "totals.csv", historyPath = "history.csv", outDir = "site"] = process.argv.slice(2);
const here = dirname(fileURLToPath(import.meta.url));

// --- small CSV reader (quoted fields, "" escapes) ---
function parseLine(line) {
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
function readCsv(path) {
  const params = {};
  const lines = readFileSync(path, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/).filter(l => l.trim());
  const body = [];
  for (const l of lines) {
    if (l.startsWith("#")) l.slice(1).split(",").forEach(kv => { const [k, v] = kv.split("="); if (v !== undefined) params[k.trim()] = v.trim(); });
    else body.push(l);
  }
  const head = parseLine(body[0] || "").map(h => h.trim());
  const rows = body.slice(1).map(l => Object.fromEntries(parseLine(l).map((v, i) => [head[i], v.trim()])));
  return { params, rows };
}
// same matching as the gatekeeper: ignore capitals, "the", punctuation
const pubkey = s => String(s).trim().toLowerCase().replace(/&/g, " and ").replace(/['\u2019\u2018`.,!?"]/g, "")
  .replace(/[-_/]/g, " ").split(/\s+/).filter(w => w && w !== "the").join(" ");

const totals = readCsv(totalsPath);
const history = readCsv(historyPath).rows.filter(r => r.pub);

const pubs = {};
const entry = name => (pubs[pubkey(name)] ||= { name, popularity: 0, votes: 0, voters: 0, listed: false, onWheel: false,
  isNew: false, rating: null, ratings: 0, visits: 0, lastVisit: null, lastDraw: null });
for (const r of totals.rows) {
  if (!r.pub) continue;
  const e = entry(r.pub);
  e.name = r.pub;
  e.popularity = parseFloat(r.popularity) || 0;
  e.votes = parseInt(r.votes) || 0;
  e.voters = parseInt(r.voters) || 0;
  e.listed = r.listed === "true";
  e.onWheel = r.eligible === "true";
  e.isNew = r.base !== "true" && r.listed === "true";
  e.ratings = parseInt(r.ratings) || 0;
  e.rating = e.ratings > 0 && r.rating !== "" ? parseFloat(r.rating) : null;
}
history.forEach((h, i) => {
  const e = entry(h.pub);
  e.visits += 1; e.lastVisit = h.date || null; e.lastDraw = i + 1;
});

const now = new Date();
const data = {
  updated: new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", weekday: "short", day: "numeric",
    month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(now),
  params: totals.params,
  pubs: Object.values(pubs),
  history: history.map((h, i) => ({ draw: i + 1, date: h.date || "", pub: h.pub })).reverse()
};

const template = readFileSync(join(here, "rankings.html"), "utf8");
if (!template.includes("__RANKINGS_DATA__")) { console.error("rankings.html has no __RANKINGS_DATA__ placeholder."); process.exit(1); }
const json = JSON.stringify(data).replace(/</g, "\\u003c");
writeFileSync(join(outDir, "rankings.html"), template.replace("__RANKINGS_DATA__", json));
console.log(`Rankings page written: ${data.pubs.filter(p => p.ratings).length} rated pubs, ${data.history.length} visits.`);
