// Runs every day in GitHub Actions (.github/workflows/update-listings.yml).
// 1. Asks RentCast for every active rental within 1.5 miles of Gonzaga (1 API request).
// 2. Merges with yesterday's data/listings.json: keeps "first seen" dates, stamps
//    "last confirmed" = today, and drops anything that's no longer listed.
// 3. Writes data/listings.json and data/stats.json. The workflow commits them,
//    which makes Cloudflare Pages redeploy the site.

import { readFile, writeFile } from "node:fs/promises";
import { GU, mergeListings, applyCorrections } from "./lib.mjs";

const KEY = process.env.RENTCAST_API_KEY;
const RADIUS_MILES = 1.5;

async function readJson(path, fallback) {
  try { return JSON.parse(await readFile(path, "utf8")); } catch { return fallback; }
}

async function main() {
  if (!KEY) {
    console.error("RENTCAST_API_KEY is not set. Add it under Settings → Secrets and variables → Actions.");
    process.exit(1);
  }
  const url = new URL("https://api.rentcast.io/v1/listings/rental/long-term");
  url.search = new URLSearchParams({
    latitude: GU.lat, longitude: GU.lng, radius: RADIUS_MILES, status: "Active", limit: 500,
  }).toString();

  const res = await fetch(url, { headers: { "X-Api-Key": KEY, Accept: "application/json" } });
  if (!res.ok) {
    console.error(`RentCast returned ${res.status}: ${(await res.text()).slice(0, 300)}`);
    console.error("Nothing was changed. Yesterday's listings stay on the site.");
    process.exit(1);
  }
  const fetched = await res.json();
  if (!Array.isArray(fetched)) {
    console.error("Unexpected response from RentCast; nothing was changed.");
    process.exit(1);
  }

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
  const prev = await readJson("public/data/listings.json", { listings: [] });
  const merged = mergeListings(prev.listings, fetched, today);
  const { added, removed } = merged;
  const corrections = await readJson("public/data/corrections.json", {});
  const listings = applyCorrections(merged.listings, corrections);

  await writeFile(
    "public/data/listings.json",
    JSON.stringify({ updated: today, radiusMiles: RADIUS_MILES, source: "RentCast", listings }, null, 1) + "\n"
  );

  const stats = await readJson("public/data/stats.json", { history: [] });
  const history = stats.history || [];
  const todayEntry = history.find((h) => h.date === today);
  if (todayEntry) { // ran more than once today (e.g. a manual run): add to today's totals
    todayEntry.active = listings.length;
    todayEntry.added += added;
    todayEntry.removed += removed;
  } else {
    history.push({ date: today, active: listings.length, added, removed });
  }
  stats.listingsUpdated = today;
  stats.activeListings = listings.length;
  stats.addedLastRun = added;
  stats.removedLastRun = removed;
  stats.totalRemoved = history.reduce((sum, h) => sum + (h.removed || 0), 0);
  stats.history = history.slice(-90);
  await writeFile("public/data/stats.json", JSON.stringify(stats, null, 1) + "\n");

  console.log(`RentCast returned ${fetched.length} records → ${listings.length} active listings (${added} new, ${removed} removed).`);
}

main().catch((err) => { console.error(err); process.exit(1); });
