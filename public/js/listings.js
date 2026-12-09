// Live Listings page: reads data/listings.json (written daily by GitHub Actions)
// and /api/flags (student "already rented" reports, stored in Cloudflare KV).

const HIDE_AT = 3;
let listings = [];
let flags = {};
let reportedByMe = new Set();

try { reportedByMe = new Set(JSON.parse(localStorage.getItem("zh-reported") || "[]")); } catch {}

function perBed(l) {
  return l.price && l.beds ? l.price / l.beds : null;
}

function freshnessChip(l) {
  const d = daysAgo(l.lastConfirmed);
  if (d != null && d <= 2) return `<span class="chip good">✓ Confirmed ${agoText(l.lastConfirmed)}</span>`;
  return `<span class="chip warn">Last confirmed ${agoText(l.lastConfirmed)}</span>`;
}

function card(l) {
  const walk = walkMinutes(l.miles);
  const pb = perBed(l);
  const n = flags[l.id] || 0;
  const isNew = daysAgo(l.firstSeen) != null && daysAgo(l.firstSeen) <= 3;
  const beds = l.beds === 0 ? "Studio" : l.beds != null ? `${l.beds} bed` : null;
  const contact = [
    l.contactName && `<strong>${escapeHtml(l.contactName)}</strong>`,
    l.contactPhone && `<a href="tel:${escapeHtml(l.contactPhone)}">${escapeHtml(l.contactPhone)}</a>`,
    l.contactEmail && `<a href="mailto:${escapeHtml(l.contactEmail)}">${escapeHtml(l.contactEmail)}</a>`,
    /^https?:\/\//i.test(l.contactWebsite || "") && `<a href="${escapeHtml(l.contactWebsite)}" target="_blank" rel="noopener">Website</a>`,
  ].filter(Boolean).join(" · ");
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.address)}`;
  const mine = reportedByMe.has(l.id);

  return `
    <article class="listing">
      <div class="price">${money(l.price)}<span class="per"> /mo${pb ? ` · ${money(pb)} per bedroom` : ""}</span></div>
      <div class="addr">${escapeHtml(l.address)}</div>
      <div class="facts">
        ${beds ? `<span class="chip">${beds}</span>` : ""}
        ${l.baths != null ? `<span class="chip">${l.baths} bath</span>` : ""}
        ${l.sqft ? `<span class="chip">${l.sqft.toLocaleString()} sq ft</span>` : ""}
        ${l.type ? `<span class="chip">${escapeHtml(l.type)}</span>` : ""}
        <span class="chip">🚶 ~${walk} min to campus</span>
      </div>
      <div class="facts">
        ${freshnessChip(l)}
        ${isNew ? `<span class="chip good">New this week</span>` : ""}
        ${n ? `<span class="chip bad">${n} student${n > 1 ? "s" : ""} say it's rented</span>` : ""}
      </div>
      ${l.listedDate ? `<div class="small muted">Listed ${niceDate(l.listedDate)}</div>` : ""}
      <div class="contact">${contact || `<a href="https://www.google.com/search?q=${encodeURIComponent('"' + l.address.split(",")[0] + '" Spokane for rent')}" target="_blank" rel="noopener">Find the landlord's listing →</a>`}</div>
      <div class="actions">
        <a class="small" href="${maps}" target="_blank" rel="noopener">Open in Maps</a>
        <a class="small" href="map.html#${encodeURIComponent(l.id)}">Show on rental map</a>
        <button class="small ghost" data-report="${escapeHtml(l.id)}" ${mine ? "disabled" : ""}>${mine ? "Reported" : "Already rented?"}</button>
      </div>
    </article>`;
}

function render() {
  const beds = +document.getElementById("f-beds").value || 0;
  const maxPer = +document.getElementById("f-per").value || Infinity;
  const maxWalk = +document.getElementById("f-walk").value || Infinity;
  const sort = document.getElementById("f-sort").value;
  const showReported = document.getElementById("f-reported").checked;

  let rows = listings.filter((l) => {
    if (beds && !(l.beds >= beds)) return false;
    const pb = perBed(l);
    if (maxPer !== Infinity && !(pb != null && pb <= maxPer)) return false;
    if (walkMinutes(l.miles) > maxWalk) return false;
    if (!showReported && (flags[l.id] || 0) >= HIDE_AT) return false;
    return true;
  });

  const by = {
    walk: (a, b) => a.miles - b.miles,
    per: (a, b) => (perBed(a) ?? 1e9) - (perBed(b) ?? 1e9),
    price: (a, b) => (a.price ?? 1e9) - (b.price ?? 1e9),
    new: (a, b) => String(b.firstSeen).localeCompare(String(a.firstSeen)),
  };
  rows.sort(by[sort]);

  const hidden = listings.filter((l) => (flags[l.id] || 0) >= HIDE_AT).length;
  document.getElementById("count").textContent =
    `${rows.length} listing${rows.length === 1 ? "" : "s"}` + (hidden && !showReported ? ` (${hidden} hidden as reported rented)` : "");
  document.getElementById("results").innerHTML = rows.map(card).join("") ||
    '<p class="muted" style="grid-column:1/-1">Nothing matches those filters. Try widening them.</p>';
}

document.getElementById("results").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-report]");
  if (!btn) return;
  const id = btn.dataset.report;
  btn.disabled = true;
  btn.textContent = "Sending…";
  try {
    const res = await fetch("api/flags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (!res.ok) throw new Error();
    const { n } = await res.json();
    flags[id] = n;
    reportedByMe.add(id);
    try { localStorage.setItem("zh-reported", JSON.stringify([...reportedByMe])); } catch {}
    render();
  } catch {
    btn.disabled = false;
    btn.textContent = "Couldn't send. Try again";
  }
});

for (const id of ["f-beds", "f-per", "f-walk", "f-sort", "f-reported"]) {
  document.getElementById(id).addEventListener("change", render);
}

(async () => {
  const data = await getJson("data/listings.json", { listings: [] });
  listings = data.listings || [];
  flags = (await getJson("api/flags", { counts: {} })).counts || {};
  document.getElementById("updated").textContent = data.updated
    ? `Last update: ${niceDate(data.updated)} (${agoText(data.updated)}).`
    : "";
  document.getElementById("empty-note").classList.toggle("hidden", listings.length > 0);
  render();
})();
