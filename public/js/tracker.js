// Live tracker: charts the daily history the GitHub Actions job saves in data/stats.json.
// Chart 1: active listings each day (one line).
// Chart 2: listings added vs. removed each day (grouped bars). Launch day is left out,
//          because it counts the first full load rather than a day's change.

(() => {
  const root = document.getElementById("tracker");
  if (!root) return;

  const C = { line: "#24372f", added: "#008f8c", removed: "#d66a35", surface: "#ffffff" };
  const SVGNS = "http://www.w3.org/2000/svg";
  let history = [];

  const el = (tag, attrs = {}, parent) => {
    const n = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (parent) parent.appendChild(n);
    return n;
  };
  const shortDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

  function niceStep(range, target = 4) {
    const raw = range / target;
    const mag = 10 ** Math.floor(Math.log10(raw || 1));
    const n = raw / mag;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag;
  }

  // ---- tooltip (one per chart card) ----
  function tipFor(card) {
    let tip = card.querySelector(".chart-tip");
    if (!tip) { tip = document.createElement("div"); tip.className = "chart-tip hidden"; card.appendChild(tip); }
    return tip;
  }
  function showTip(card, x, y, date, rows) {
    const tip = tipFor(card);
    tip.textContent = "";
    const d = document.createElement("div"); d.className = "t-date"; d.textContent = date; tip.appendChild(d);
    for (const [label, value, color] of rows) {
      const r = document.createElement("div"); r.className = "t-row";
      const k = document.createElement("i"); k.className = "t-key"; k.style.background = color === C.line ? "#9fd3c0" : color;
      const b = document.createElement("b"); b.textContent = value;
      const s = document.createElement("span"); s.textContent = label;
      r.append(k, b, s); tip.appendChild(r);
    }
    tip.style.left = `${x}px`; tip.style.top = `${y}px`;
    tip.classList.remove("hidden");
  }
  const hideTip = (card) => tipFor(card).classList.add("hidden");

  function attachHover(card, svg, target, getTip) {
    const show = () => {
      const [px, py, date, rows] = getTip();
      const sb = svg.getBoundingClientRect(), cb = card.getBoundingClientRect();
      const scale = sb.width / svg.viewBox.baseVal.width;
      showTip(card, sb.left - cb.left + px * scale, sb.top - cb.top + py * scale, date, rows);
    };
    target.addEventListener("pointerenter", show);
    target.addEventListener("pointermove", show);
    target.addEventListener("pointerleave", () => hideTip(card));
    target.addEventListener("focus", show);
    target.addEventListener("blur", () => hideTip(card));
  }

  // ---- Chart 1: active listings ----
  function drawActive() {
    const card = document.getElementById("chart-active");
    const host = card.querySelector(".chart");
    host.textContent = "";
    const W = Math.max(280, host.clientWidth), H = 220, m = { t: 22, r: 30, b: 28, l: 34 };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Active listings each day" }, host);
    const vals = history.map((h) => h.active);
    const lo = Math.max(0, Math.min(...vals) - 10), hi = Math.max(...vals) + 10;
    const step = niceStep(hi - lo);
    const y0 = Math.floor(lo / step) * step, y1 = Math.ceil(hi / step) * step;
    const x = (i) => history.length === 1 ? (m.l + W - m.r) / 2 : m.l + 12 + (i * (W - m.l - m.r - 24)) / (history.length - 1);
    const y = (v) => m.t + (H - m.t - m.b) * (1 - (v - y0) / (y1 - y0));

    const grid = el("g", { class: "grid" }, svg), axis = el("g", { class: "axis" }, svg);
    for (let v = y0; v <= y1 + 1e-9; v += step) {
      el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el("text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end" }, axis).textContent = v;
    }
    const every = Math.ceil(history.length / 7);
    history.forEach((h, i) => {
      if (i % every === 0 || i === history.length - 1)
        el("text", { x: x(i), y: H - 8, "text-anchor": "middle" }, axis).textContent = shortDate(h.date);
    });

    if (history.length > 1)
      el("path", { d: history.map((h, i) => `${i ? "L" : "M"}${x(i)},${y(h.active)}`).join(""), fill: "none", stroke: C.line, "stroke-width": 2, "stroke-linejoin": "round", "stroke-linecap": "round" }, svg);
    const cross = el("line", { y1: m.t, y2: H - m.b, stroke: "#b9b2a5", "stroke-width": 1, opacity: 0 }, svg);
    history.forEach((h, i) => el("circle", { cx: x(i), cy: y(h.active), r: 4, fill: C.line, stroke: C.surface, "stroke-width": 2 }, svg));

    // direct label on the latest value only
    const last = history[history.length - 1];
    el("text", { class: "val", x: x(history.length - 1), y: y(last.active) - 10, "text-anchor": "middle" }, svg).textContent = last.active;

    // hit bands: the crosshair snaps to the nearest day
    const band = history.length === 1 ? W - m.l - m.r : (W - m.l - m.r - 24) / (history.length - 1);
    history.forEach((h, i) => {
      const r = el("rect", { x: x(i) - band / 2, y: m.t, width: band, height: H - m.t - m.b, fill: "transparent", tabindex: 0, "data-tip": "", "aria-label": `${shortDate(h.date)}: ${h.active} active listings` }, svg);
      attachHover(card, svg, r, () => {
        cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("opacity", 1);
        return [x(i), y(h.active) - 6, shortDate(h.date), [["active listings", h.active, C.line]]];
      });
      r.addEventListener("pointerleave", () => cross.setAttribute("opacity", 0));
      r.addEventListener("blur", () => cross.setAttribute("opacity", 0));
    });
  }

  // ---- Chart 2: added vs removed ----
  function drawChanges() {
    const card = document.getElementById("chart-changes");
    const host = card.querySelector(".chart");
    host.textContent = "";
    const days = history.slice(1);
    if (!days.length) {
      const p = document.createElement("p"); p.className = "tracker-note";
      p.textContent = "Daily changes appear here after the second automatic update.";
      host.appendChild(p); return;
    }
    const W = Math.max(280, host.clientWidth), H = 220, m = { t: 22, r: 12, b: 28, l: 34 };
    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Listings added and removed each day" }, host);
    const max = Math.max(4, ...days.map((d) => Math.max(d.added, d.removed)));
    const step = niceStep(max), y1 = Math.ceil(max / step) * step;
    const y = (v) => m.t + (H - m.t - m.b) * (1 - v / y1);
    const band = (W - m.l - m.r) / days.length;
    const bw = Math.max(6, Math.min(26, band * 0.28));
    const grid = el("g", { class: "grid" }, svg), axis = el("g", { class: "axis" }, svg);
    for (let v = 0; v <= y1 + 1e-9; v += step) {
      if (v > 0) el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }, grid);
      el("text", { x: m.l - 6, y: y(v) + 4, "text-anchor": "end" }, axis).textContent = v;
    }
    el("line", { class: "baseline", x1: m.l, x2: W - m.r, y1: y(0), y2: y(0) }, svg);
    const labelValues = days.length <= 10;
    const every = Math.ceil(days.length / 7);

    // rounded top (4px), square at the baseline
    const bar = (bx, v, color) => {
      const top = y(v), h = y(0) - top;
      if (h <= 0) return;
      const r = Math.min(4, h, bw / 2);
      el("path", { d: `M${bx},${y(0)} V${top + r} Q${bx},${top} ${bx + r},${top} H${bx + bw - r} Q${bx + bw},${top} ${bx + bw},${top + r} V${y(0)} Z`, fill: color }, svg);
    };
    days.forEach((d, i) => {
      const cx = m.l + band * i + band / 2;
      const ax = cx - bw - 1, rx = cx + 1; // 2px gap between the pair
      bar(ax, d.added, C.added);
      bar(rx, d.removed, C.removed);
      if (labelValues) {
        el("text", { class: "val", x: ax + bw / 2, y: y(d.added) - 5, "text-anchor": "middle" }, svg).textContent = d.added;
        el("text", { class: "val", x: rx + bw / 2, y: y(d.removed) - 5, "text-anchor": "middle" }, svg).textContent = d.removed;
      }
      if (i % every === 0 || i === days.length - 1)
        el("text", { x: cx, y: H - 8, "text-anchor": "middle" }, axis).textContent = shortDate(d.date);
      const hit = el("rect", { x: cx - band / 2, y: m.t, width: band, height: H - m.t - m.b, fill: "transparent", tabindex: 0, "data-tip": "", "aria-label": `${shortDate(d.date)}: ${d.added} added, ${d.removed} removed` }, svg);
      attachHover(card, svg, hit, () => [cx, y(Math.max(d.added, d.removed)) - 8, shortDate(d.date), [["new listings", d.added, C.added], ["removed automatically", d.removed, C.removed]]]);
    });
  }

  function fillStatsAndTable() {
    const set = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
    const after = history.slice(1);
    set("t-active", history.at(-1).active);
    set("t-added", after.reduce((s, h) => s + h.added, 0));
    set("t-removed", history.reduce((s, h) => s + h.removed, 0));
    set("t-days", history.length);
    const tbody = document.getElementById("tracker-rows");
    tbody.textContent = "";
    for (const h of [...history].reverse()) {
      const tr = tbody.insertRow();
      for (const v of [niceDate(h.date), h.active, h.date === history[0].date ? `${h.added} (first load)` : h.added, h.removed]) tr.insertCell().textContent = v;
    }
    set("tracker-since", niceDate(history[0].date));
  }

  function drawAll() { drawActive(); drawChanges(); }

  (async () => {
    const stats = await getJson("data/stats.json", {});
    history = (stats.history || []).filter((h) => h && h.date);
    if (!history.length) { root.querySelector(".tracker-body").classList.add("hidden"); root.querySelector(".tracker-empty").classList.remove("hidden"); return; }
    fillStatsAndTable();
    drawAll();
    let t; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(drawAll, 150); });
  })();
})();
