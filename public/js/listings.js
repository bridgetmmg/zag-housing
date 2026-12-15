// Live Listings page: reads data/listings.json (written daily by GitHub Actions)
// and /api/flags (student "already rented" reports, stored in Cloudflare KV).

const HIDE_AT = 3;
let listings = [];
let flags = {};
let reportedByMe = new Set();

try { reportedByMe = new Set(JSON.parse(localStorage.getItem("zh-reported") || "[]")); } catch {}

// ---- Save & compare: saved listings live in this browser (localStorage) ----
// Each saved entry keeps a snapshot, so a listing that later disappears can still be compared.
let saved = {};
try { saved = JSON.parse(localStorage.getItem("zh-saved") || "{}"); } catch {}
const persistSaved = () => { try { localStorage.setItem("zh-saved", JSON.stringify(saved)); } catch {} };
const isSaved = (id) => Object.prototype.hasOwnProperty.call(saved, id);

// Rent per bedroom, left blank when the data looks unreliable (see scripts/lib.mjs checkListing).
function perBed(l) {
  if (l.priceCheck) return null;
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
    <article class="listing${isSaved(l.id) ? " is-saved" : ""}">
      <button class="save-btn" data-save="${escapeHtml(l.id)}" aria-pressed="${isSaved(l.id)}" aria-label="${isSaved(l.id) ? "Remove from" : "Save to"} shortlist" title="${isSaved(l.id) ? "Saved" : "Save to shortlist"}">${isSaved(l.id) ? "♥" : "♡"}</button>
      <div class="price">${money(l.price)}<span class="per"> /mo${l.room ? " · single room" : pb ? ` · ${money(pb)} per bedroom` : ""}</span></div>
      <div class="addr">${escapeHtml(l.address)}</div>
      <div class="facts">
        ${beds ? `<span class="chip">${beds}</span>` : ""}
        ${l.baths != null ? `<span class="chip">${l.baths} bath</span>` : ""}
        ${l.sqft ? `<span class="chip">${l.sqft.toLocaleString()} sq ft</span>` : ""}
        ${l.type ? `<span class="chip">${escapeHtml(l.type)}</span>` : ""}
        <span class="chip">~${walk} min walk to campus</span>
      </div>
      <div class="facts">
        ${freshnessChip(l)}
        ${isNew ? `<span class="chip good">New this week</span>` : ""}
        ${n ? `<span class="chip bad">${n} student${n > 1 ? "s" : ""} say it's rented</span>` : ""}
        ${l.priceCheck ? `<span class="chip warn">Check price</span>` : ""}
        ${l.corrected ? `<span class="chip good">Corrected</span>` : ""}
      </div>
      ${l.priceCheck ? `<div class="data-note">${escapeHtml(l.priceCheck)}</div>` : ""}
      ${l.corrected ? `<div class="data-note ok">${escapeHtml(l.corrected)}</div>` : ""}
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
  const onlySaved = document.getElementById("f-saved").checked;

  let rows = listings.filter((l) => {
    if (beds && !(l.beds >= beds)) return false;
    const pb = perBed(l);
    if (maxPer !== Infinity && !(pb != null && pb <= maxPer)) return false;
    if (walkMinutes(l.miles) > maxWalk) return false;
    if (!showReported && (flags[l.id] || 0) >= HIDE_AT) return false;
    if (onlySaved && !isSaved(l.id)) return false;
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

document.getElementById("results").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-save]");
  if (!btn) return;
  const id = btn.dataset.save;
  if (isSaved(id)) delete saved[id];
  else {
    const l = listings.find((x) => x.id === id);
    if (l) saved[id] = { ...l, savedOn: new Date().toISOString().slice(0, 10) };
  }
  persistSaved();
  render();
  updateShortlist();
});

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

// ---- shortlist bar + compare dialog ----
function savedList() {
  // Use today's data when the listing is still live; otherwise the saved snapshot.
  return Object.values(saved).map((snap) => {
    const live = listings.find((l) => l.id === snap.id);
    return live ? { ...live, savedOn: snap.savedOn, gone: false } : { ...snap, gone: true };
  });
}

function shortAddress(a) { return String(a || "").split(",")[0]; }

function updateShortlist() {
  const list = savedList();
  const bar = document.getElementById("shortlist");
  bar.classList.toggle("hidden", list.length === 0);
  document.body.classList.toggle("has-shortlist", list.length > 0);
  document.getElementById("saved-count").textContent = list.length;
  const names = document.getElementById("saved-names");
  names.textContent = "";
  for (const l of list) {
    const chip = document.createElement("span");
    chip.className = "saved-chip";
    chip.textContent = shortAddress(l.address);
    const x = document.createElement("button");
    x.className = "chip-x";
    x.setAttribute("aria-label", `Remove ${shortAddress(l.address)} from shortlist`);
    x.textContent = "×";
    x.addEventListener("click", () => { delete saved[l.id]; persistSaved(); render(); updateShortlist(); renderCompare(); });
    chip.appendChild(x);
    names.appendChild(chip);
  }
  document.getElementById("open-compare").disabled = list.length < 2;
  document.getElementById("open-compare").textContent = list.length < 2 ? "Save 2+ to compare" : `Compare ${list.length}`;
}

function renderCompare() {
  const list = savedList();
  const table = document.getElementById("compare-table");
  table.textContent = "";
  if (!list.length) { document.getElementById("compare").close(); return; }

  // Rows: label, value getter, display formatter, and which direction is "best" (if any).
  const rows = [
    ["Rent / month", (l) => l.price, (v) => money(v), "low"],
    ["Rent per bedroom", (l) => perBed(l), (v, l) => (l.priceCheck ? "Unclear: check price" : money(v)), "low"],
    ["Bedrooms", (l) => l.beds, (v) => (v === 0 ? "Studio" : v ?? "—"), null],
    ["Bathrooms", (l) => l.baths, (v) => v ?? "—", null],
    ["Size", (l) => l.sqft, (v) => (v ? `${v.toLocaleString()} sq ft` : "—"), "high"],
    ["Type", (l) => l.type, (v) => v || "—", null],
    ["Walk to campus", (l) => walkMinutes(l.miles), (v) => `~${v} min`, "low"],
    ["Last confirmed", (l) => l.lastConfirmed, (v, l) => (l.gone ? "No longer listed" : agoText(v)), null],
    ["Listed since", (l) => l.listedDate, (v) => niceDate(v), null],
  ];

  const head = table.createTHead().insertRow();
  head.appendChild(document.createElement("th"));
  for (const l of list) {
    const th = document.createElement("th");
    th.scope = "col";
    const name = document.createElement("div");
    name.className = "cmp-addr";
    name.textContent = shortAddress(l.address);
    th.appendChild(name);
    if (l.gone) {
      const g = document.createElement("div");
      g.className = "chip warn";
      g.textContent = "Removed: no longer on the market";
      th.appendChild(g);
    }
    head.appendChild(th);
  }

  const body = table.createTBody();
  for (const [label, get, fmt, best] of rows) {
    const tr = body.insertRow();
    const th = document.createElement("th");
    th.scope = "row";
    th.textContent = label;
    tr.appendChild(th);
    const vals = list.map((l) => (l.gone && best ? null : get(l)));
    const nums = vals.filter((v) => typeof v === "number");
    const target = best && nums.length > 1 ? (best === "low" ? Math.min(...nums) : Math.max(...nums)) : null;
    list.forEach((l, i) => {
      const td = tr.insertCell();
      td.textContent = fmt(get(l), l);
      if (target != null && vals[i] === target) {
        td.classList.add("best");
        const star = document.createElement("span");
        star.className = "best-tag";
        star.textContent = " ★ best";
        td.appendChild(star);
      }
    });
  }

  const actions = body.insertRow();
  actions.appendChild(document.createElement("th"));
  for (const l of list) {
    const td = actions.insertCell();
    const links = document.createElement("div");
    links.className = "cmp-actions";
    const maps = document.createElement("a");
    maps.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(l.address)}`;
    maps.target = "_blank"; maps.rel = "noopener"; maps.textContent = "Open in Maps";
    const rm = document.createElement("button");
    rm.className = "ghost small"; rm.textContent = "Remove";
    rm.addEventListener("click", () => { delete saved[l.id]; persistSaved(); render(); updateShortlist(); renderCompare(); });
    links.append(maps, rm);
    td.appendChild(links);
  }
}

document.getElementById("open-compare").addEventListener("click", () => {
  renderCompare();
  document.getElementById("compare").showModal();
});
document.getElementById("close-compare").addEventListener("click", () => document.getElementById("compare").close());
document.getElementById("compare").addEventListener("click", (e) => { if (e.target.id === "compare") e.target.close(); });

for (const id of ["f-beds", "f-per", "f-walk", "f-sort", "f-reported", "f-saved"]) {
  document.getElementById(id).addEventListener("change", render);
}

(async () => {
  const data = await getJson("data/listings.json", { listings: [] });
  listings = data.listings || [];
  document.getElementById("updated").textContent = data.updated
    ? `Last update: ${niceDate(data.updated)} (${agoText(data.updated)}).`
    : "";
  document.getElementById("empty-note").classList.toggle("hidden", listings.length > 0);
  render();
  updateShortlist();
  // Student "already rented" reports load after the listings are on screen.
  flags = (await getJson("api/flags", { counts: {} }, "no-store")).counts || {};
  if (Object.keys(flags).length) render();
})();
