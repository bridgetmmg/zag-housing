// Builds data/rentals.json: every likely rental in the Logan neighborhood, listed or not.
// Runs in GitHub Actions (.github/workflows/build-rentals.yml) once a month, or on demand.
//
// Source: Spokane County Assessor public parcel layer (free, no key):
//   https://gismo.spokanecounty.org/arcgis/rest/services/Assessor/SCOUTSimple/MapServer/0
// Rule: a residential parcel is a "likely rental" when neither the owner's mailing address
// nor the taxpayer's address is the house itself. Owner names are NOT saved, only the
// type of owner (Gonzaga, company, or individual).

import { readFile, writeFile } from "node:fs/promises";
import { GU, LOGAN_BOX, classifyParcel, milesBetween, polygonCenter } from "./lib.mjs";

const LAYER = "https://gismo.spokanecounty.org/arcgis/rest/services/Assessor/SCOUTSimple/MapServer/0/query";
const FIELDS = "OBJECTID,site_address,prop_use_desc,owner_name,owner_address1,taxpayer_address1";
const BATCH = 200;

async function query(params) {
  const body = new URLSearchParams({ f: "json", ...params });
  const res = await fetch(LAYER, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  if (!res.ok) throw new Error(`County GIS returned ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`County GIS error: ${JSON.stringify(json.error)}`);
  return json;
}

async function main() {
  const box = `${LOGAN_BOX.xmin},${LOGAN_BOX.ymin},${LOGAN_BOX.xmax},${LOGAN_BOX.ymax}`;
  const spatial = {
    geometry: box, geometryType: "esriGeometryEnvelope", inSR: "4326", spatialRel: "esriSpatialRelIntersects",
  };
  const ids = (await query({ where: "1=1", returnIdsOnly: "true", ...spatial })).objectIds || [];
  console.log(`County parcels in the Logan box: ${ids.length}`);
  if (!ids.length) throw new Error("No parcels came back; leaving data/rentals.json unchanged.");

  const byAddress = new Map();
  const useCounts = {};
  for (let i = 0; i < ids.length; i += BATCH) {
    const chunk = ids.slice(i, i + BATCH);
    const json = await query({
      objectIds: chunk.join(","), outFields: FIELDS, returnGeometry: "true", outSR: "4326",
      maxAllowableOffset: "0.00005",
    });
    for (const f of json.features || []) {
      const use = f.attributes.prop_use_desc || "(blank)";
      useCounts[use] = (useCounts[use] || 0) + 1;
      const r = classifyParcel(f.attributes);
      if (!r) continue;
      const c = polygonCenter(f.geometry);
      if (!c) continue;
      const existing = byAddress.get(r.address);
      if (existing) { existing.parcels++; continue; } // condos: one pin per building
      byAddress.set(r.address, {
        address: r.address, lat: c.lat, lng: c.lng, use: r.use, owner: r.owner, parcels: 1,
        miles: +milesBetween(GU, c).toFixed(2),
      });
    }
    process.stdout.write(`  fetched ${Math.min(i + BATCH, ids.length)}/${ids.length}\r`);
  }
  console.log("\nProperty-use descriptions seen (check that the residential filter looks right):");
  for (const [k, v] of Object.entries(useCounts).sort((a, b) => b[1] - a[1])) console.log(`  ${v}\t${k}`);

  const rentals = [...byAddress.values()].sort((a, b) => a.miles - b.miles);
  if (rentals.length < 50) throw new Error(`Only ${rentals.length} rentals found; something looks wrong, so nothing was saved.`);
  const counts = rentals.reduce((acc, r) => ((acc[r.owner] = (acc[r.owner] || 0) + 1), acc), {});
  const out = {
    built: new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }),
    source: "Spokane County Assessor parcel data",
    parcelsChecked: ids.length,
    count: rentals.length,
    byOwnerType: counts,
    rentals,
  };
  await writeFile("public/data/rentals.json", JSON.stringify(out) + "\n");

  try {
    const stats = JSON.parse(await readFile("public/data/stats.json", "utf8"));
    stats.rentalsBuilt = out.built;
    stats.rentalCount = out.count;
    await writeFile("public/data/stats.json", JSON.stringify(stats, null, 1) + "\n");
  } catch { /* stats file is optional */ }

  console.log(`Saved ${rentals.length} likely rentals (${JSON.stringify(counts)}).`);
}

main().catch((err) => { console.error(err.message || err); process.exit(1); });
