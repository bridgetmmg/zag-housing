// Shared helpers for the data scripts. No outside packages needed (Node 20+).

// Gonzaga University, College Hall (center point for distances and searches).
export const GU = { lat: 47.6672, lng: -117.4022 };

// Box around the Logan neighborhood: Spokane River (south) to Euclid Ave (north),
// Division St (west) to Greene St (east).
export const LOGAN_BOX = { xmin: -117.4115, ymin: 47.6585, xmax: -117.379, ymax: 47.683 };

export function milesBetween(a, b) {
  const R = 3958.8;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const ABBREV = {
  AVENUE: "AVE", AV: "AVE", STREET: "ST", BOULEVARD: "BLVD", DRIVE: "DR", ROAD: "RD",
  LANE: "LN", PLACE: "PL", COURT: "CT", NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W",
};

// Turns "1012 E. Sharp Avenue, Apt 2" into "1012 E SHARP AVE" so two spellings of the
// same address compare equal.
export function normalizeAddress(addr) {
  if (!addr) return "";
  let s = String(addr).toUpperCase().split(",")[0];
  s = s.replace(/\b(APT|UNIT|STE|#)\s*\S+$/g, "");
  s = s.replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  return s
    .split(" ")
    .map((w) => ABBREV[w] || w)
    .join(" ");
}

// House number + street name, ignoring direction and street type, e.g. "1012 SHARP".
export function addressKey(addr) {
  const parts = normalizeAddress(addr).split(" ");
  if (parts.length < 2 || !/^\d+/.test(parts[0])) return "";
  const rest = parts.slice(1).filter((w) => !["N", "S", "E", "W", "AVE", "ST", "BLVD", "DR", "RD", "LN", "PL", "CT"].includes(w));
  return rest.length ? `${parts[0]} ${rest[0]}` : "";
}

export function ownerType(name) {
  const n = String(name || "").toUpperCase();
  if (n.includes("GONZAGA")) return "gonzaga";
  if (/\b(LLC|L L C|INC|CORP|CORPORATION|CO|LP|LLP|LTD|TRUST|HOLDINGS|PROPERTIES|PROPERTY|RENTALS|INVESTMENTS?|MANAGEMENT|GROUP|PARTNERS|ENTERPRISES)\b/.test(n))
    return "company";
  return "individual";
}

// Spokane County property-use names for homes: "Single Unit", "Two-to-Four Unit",
// "Five-Plus Unit", "Other Residential" (seen in the county data, Dec 2026).
// Everything else (Wholesale, Hotel/Motel, Inst Lodging, Vacant Land, Retail…) is skipped.
const RESIDENTIAL = /\bUNIT\b|RESIDENTIAL|CONDO|DUPLEX|TRIPLEX|FOURPLEX|APARTMENT/;

export function isResidentialUse(desc) {
  return RESIDENTIAL.test(String(desc || "").toUpperCase());
}

// Center point of a polygon from the county (first ring, simple average).
export function polygonCenter(geometry) {
  const ring = geometry?.rings?.[0];
  if (!ring || !ring.length) return null;
  let x = 0, y = 0;
  for (const [px, py] of ring) { x += px; y += py; }
  return { lat: +(y / ring.length).toFixed(6), lng: +(x / ring.length).toFixed(6) };
}

// Decide whether one county parcel record is a likely rental.
// The rule: the owner's mailing address AND the taxpayer's address are both somewhere
// other than the house itself, so the owner doesn't live there.
export function classifyParcel(attrs) {
  const site = attrs.site_address;
  if (!site || !isResidentialUse(attrs.prop_use_desc)) return null;
  const siteKey = addressKey(site);
  if (!siteKey) return null;
  const ownerAddr = String(attrs.owner_address1 || "").trim();
  const taxAddr = String(attrs.taxpayer_address1 || "").trim();
  if (!ownerAddr && !taxAddr) return null; // no mailing address on file: can't tell
  // A PO box or out-of-town address has no street key, so it never matches the house.
  const ownerLivesThere = addressKey(ownerAddr) === siteKey || addressKey(taxAddr) === siteKey;
  const type = ownerType(attrs.owner_name);
  if (ownerLivesThere && type !== "gonzaga") return null;
  return { address: normalizeAddress(site), use: attrs.prop_use_desc || "", owner: type };
}

// Sanity checks for listing data. RentCast sometimes reports a per-room price as if it were
// the rent for the whole unit (common with student rentals), or a bedroom count that doesn't
// fit the size. These listings get a warning instead of misleading numbers.
export function checkListing(l) {
  delete l.priceCheck; delete l.room;
  if (/ROOM/i.test(l.address)) {
    l.room = true; // e.g. "Unit LOWERLEVELROOM3": a single room, not the whole unit
    l.priceCheck = "Single room for rent. The bedroom count is for the whole house.";
    return l;
  }
  if (l.sqft && l.beds >= 3 && l.sqft / l.beds < 120) {
    l.priceCheck = "Bedroom count and size don't match. Confirm details with the landlord.";
  } else if (l.price && l.beds >= 2 && l.price / l.beds < 400) {
    l.priceCheck = "Price looks like it may be per bedroom, not for the whole unit. Confirm with the landlord.";
  }
  return l;
}

// Manual fixes in public/data/corrections.json, keyed by listing id, e.g.
// { "940-N-Ruby-St,-Spokane,-WA-99202": { "price": 3540, "note": "Confirmed with landlord: $885 per bedroom" } }
// Fields that can be set: price, beds, baths, sqft, type, note, hide (true removes the listing).
export function applyCorrections(listings, corrections = {}) {
  const out = [];
  for (const l of listings) {
    const fix = corrections[l.id];
    if (fix && fix.hide) continue;
    if (fix) {
      for (const k of ["price", "beds", "baths", "sqft", "type"]) if (fix[k] != null) l[k] = fix[k];
      l.corrected = fix.note || "Details corrected by hand.";
      delete l.priceCheck; delete l.room;
    }
    out.push(l);
  }
  return out;
}

// Combine today's RentCast results with yesterday's file.
// - New listings get firstSeen = today.
// - Listings still on RentCast get lastConfirmed = today.
// - Listings that disappeared, or that RentCast hasn't seen in 14+ days, are removed.
export function mergeListings(prevListings, fetched, today, maxAgeDays = 14) {
  const prevById = new Map((prevListings || []).map((l) => [l.id, l]));
  const cutoff = new Date(today);
  cutoff.setUTCDate(cutoff.getUTCDate() - maxAgeDays);
  const keep = [];
  const seen = new Set();
  let added = 0;
  for (const r of fetched || []) {
    if (!r || !r.id || seen.has(r.id)) continue;
    if (r.status && r.status !== "Active") continue;
    if (r.lastSeenDate && new Date(r.lastSeenDate) < cutoff) continue;
    if (typeof r.latitude !== "number" || typeof r.longitude !== "number") continue;
    seen.add(r.id);
    const prev = prevById.get(r.id);
    if (!prev) added++;
    const contact = r.listingOffice?.name ? r.listingOffice : r.listingAgent || {};
    keep.push({
      id: r.id,
      address: r.formattedAddress || r.addressLine1 || "",
      lat: r.latitude,
      lng: r.longitude,
      type: r.propertyType || "",
      beds: r.bedrooms ?? null,
      baths: r.bathrooms ?? null,
      sqft: r.squareFootage ?? null,
      price: r.price ?? null,
      listedDate: r.listedDate ? r.listedDate.slice(0, 10) : null,
      contactName: contact.name || null,
      contactPhone: contact.phone || null,
      contactEmail: contact.email || null,
      contactWebsite: contact.website || null,
      miles: +milesBetween(GU, { lat: r.latitude, lng: r.longitude }).toFixed(2),
      firstSeen: prev?.firstSeen || today,
      lastConfirmed: today,
    });
  }
  const removed = (prevListings || []).filter((l) => !seen.has(l.id)).length;
  keep.forEach(checkListing);
  keep.sort((a, b) => a.miles - b.miles);
  return { listings: keep, added, removed };
}
