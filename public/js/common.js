// Shared helpers used on every page.

const GU = { lat: 47.6672, lng: -117.4022 }; // College Hall

// Straight-line miles between two points.
function milesBetween(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// About how long it takes to walk: 3 mph, plus 25% because streets aren't straight lines.
function walkMinutes(miles) {
  return Math.max(1, Math.round(miles * 1.25 * 20));
}

const money = (n) => (n == null ? "—" : "$" + Math.round(n).toLocaleString("en-US"));

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function niceDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso + "T12:00:00");
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

// Whole days between an ISO date and today.
function daysAgo(iso) {
  if (!iso) return null;
  const then = new Date(iso + "T12:00:00");
  const now = new Date();
  now.setHours(12, 0, 0, 0);
  return Math.round((now - then) / 86400000);
}

function agoText(iso) {
  const d = daysAgo(iso);
  if (d == null) return "never";
  if (d <= 0) return "today";
  if (d === 1) return "yesterday";
  return `${d} days ago`;
}

// "no-cache" = reuse the browser's copy but check with the server that it's still current
// (a quick "not modified" reply instead of a full download).
async function getJson(url, fallback = null, cache = "no-cache") {
  try {
    const res = await fetch(url, { cache });
    if (!res.ok) return fallback;
    return await res.json();
  } catch {
    return fallback;
  }
}

// Same address-matching rule as the data scripts: "1012 E Sharp Ave, Spokane" → "1012 SHARP".
function addressKey(addr) {
  const parts = String(addr || "").toUpperCase().split(",")[0].replace(/[^A-Z0-9 ]/g, " ").trim().split(/\s+/);
  if (parts.length < 2 || !/^\d+/.test(parts[0])) return "";
  const skip = ["N", "S", "E", "W", "NORTH", "SOUTH", "EAST", "WEST", "AVE", "AVENUE", "AV", "ST", "STREET", "BLVD", "DR", "RD", "LN", "PL", "CT"];
  const rest = parts.slice(1).filter((w) => !skip.includes(w));
  return rest.length ? `${parts[0]} ${rest[0]}` : "";
}

const OWNER_LABEL = { gonzaga: "Gonzaga-owned", company: "Company landlord", individual: "Individual landlord" };

// When a page is opened from the presentation deck (?deck=1), show a "Back to presentation"
// button on every page of the site for the rest of that browser tab's session.
(() => {
  try {
    if (new URLSearchParams(location.search).has("deck")) sessionStorage.setItem("zh-deck", "1");
    if (sessionStorage.getItem("zh-deck") !== "1" || /presentation\.html$/.test(location.pathname)) return;
    const add = () => {
      const a = document.createElement("a");
      a.className = "deck-back";
      a.href = "presentation.html";
      a.textContent = "← Back to presentation";
      document.body.appendChild(a);
    };
    if (document.body) add(); else document.addEventListener("DOMContentLoaded", add);
  } catch {}
})();
