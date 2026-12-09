// Rental Map page: county-derived rentals (data/rentals.json) + live listings (data/listings.json).

const map = L.map("map", { preferCanvas: true }).setView([GU.lat, GU.lng], 15);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19,
  attribution: "© OpenStreetMap contributors",
}).addTo(map);

const campusIcon = L.divIcon({
  className: "",
  html: '<div style="width:34px;height:34px;border-radius:50%;background:#f2e4de;border:3px solid #566946;box-shadow:0 2px 8px #3f4e3366;display:flex;align-items:center;justify-content:center;font:700 12px Inter,system-ui,sans-serif;color:#3f4e33">GU</div>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});
L.marker([GU.lat, GU.lng], { title: "Gonzaga University", icon: campusIcon, zIndexOffset: 1000 })
  .addTo(map)
  .bindPopup("<strong>Gonzaga University</strong><br>College Hall");

const layers = { listed: L.layerGroup(), gu: L.layerGroup(), rentals: L.layerGroup() };
Object.values(layers).forEach((g) => g.addTo(map));

const style = {
  listed: { radius: 8, color: "#fff", weight: 2, fillColor: "#3f4e33", fillOpacity: 1 },
  gu: { radius: 6, color: "#fff", weight: 1.5, fillColor: "#84807c", fillOpacity: 0.95 },
  rentals: { radius: 4.5, color: "#fff", weight: 1, fillColor: "#8fa39a", fillOpacity: 0.85 },
};

function titleCase(s) {
  return String(s || "").toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

(async () => {
  const [rentalData, listingData] = await Promise.all([
    getJson("data/rentals.json", { rentals: [] }),
    getJson("data/listings.json", { listings: [] }),
  ]);
  const rentals = rentalData.rentals || [];
  const listings = listingData.listings || [];

  // Match listings to county rentals by address so a listed house shows up once, in blue.
  const listingByKey = new Map();
  for (const l of listings) {
    const k = addressKey(l.address);
    if (k) listingByKey.set(k, l);
  }

  const counts = { listed: 0, gu: 0, rentals: 0 };
  const markerById = {};
  const usedListings = new Set();

  for (const r of rentals) {
    const l = listingByKey.get(addressKey(r.address));
    const kind = l ? "listed" : r.owner === "gonzaga" ? "gu" : "rentals";
    counts[kind]++;
    if (l) usedListings.add(l.id);
    const walk = walkMinutes(r.miles ?? milesBetween(GU, r));
    const popup = `
      <strong>${escapeHtml(titleCase(r.address))}</strong><br>
      ${escapeHtml(titleCase(r.use))}${r.parcels > 1 ? ` · ${r.parcels} units` : ""}<br>
      ${escapeHtml(OWNER_LABEL[r.owner] || "")} · 🚶 ~${walk} min to campus
      ${l ? `<hr style="margin:6px 0"><strong>Listed now: ${money(l.price)}/mo</strong>${l.beds ? ` · ${l.beds} bed` : ""}<br><a href="listings.html">See listing details</a>` : ""}`;
    const m = L.circleMarker([r.lat, r.lng], style[kind]).bindPopup(popup);
    m.addTo(layers[kind]);
    if (l) markerById[l.id] = m;
  }

  // Listings that aren't in the county rental set (apartments outside Logan, etc.).
  for (const l of listings) {
    if (usedListings.has(l.id)) continue;
    counts.listed++;
    const popup = `
      <strong>${escapeHtml(l.address)}</strong><br>
      <strong>${money(l.price)}/mo</strong>${l.beds ? ` · ${l.beds} bed` : ""}${l.baths ? ` · ${l.baths} bath` : ""}<br>
      🚶 ~${walkMinutes(l.miles)} min to campus<br><a href="listings.html">See listing details</a>`;
    const m = L.circleMarker([l.lat, l.lng], style.listed).bindPopup(popup);
    m.addTo(layers.listed);
    markerById[l.id] = m;
  }

  layers.listed.eachLayer((m) => m.bringToFront());

  document.getElementById("n-listed").textContent = counts.listed;
  document.getElementById("n-gu").textContent = counts.gu;
  document.getElementById("n-rentals").textContent = counts.rentals;
  document.getElementById("empty-note").classList.toggle("hidden", rentals.length > 0);
  document.getElementById("built").textContent = rentalData.built
    ? `Rental directory built ${niceDate(rentalData.built)} from ${rentalData.parcelsChecked?.toLocaleString() || "?"} county parcels. Rebuilt automatically on the 1st of each month.`
    : "";

  for (const [key, id] of [["listed", "show-listed"], ["gu", "show-gu"], ["rentals", "show-rentals"]]) {
    document.getElementById(id).addEventListener("change", (e) => {
      if (e.target.checked) layers[key].addTo(map);
      else map.removeLayer(layers[key]);
    });
  }

  // "Show on rental map" links from the listings page: map.html#<listing id>
  const target = markerById[decodeURIComponent(location.hash.slice(1))];
  if (target) {
    map.setView(target.getLatLng(), 17);
    target.openPopup();
  }
})();
