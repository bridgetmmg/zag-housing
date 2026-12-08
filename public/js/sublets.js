// Sublet Board: reads and writes /api/sublets (Cloudflare Pages Function + KV).
// Your own posts' delete tokens are kept in this browser so you can remove them later.

let posts = [];
let myTokens = {};
try { myTokens = JSON.parse(localStorage.getItem("zh-my-sublets") || "{}"); } catch {}
const saveTokens = () => { try { localStorage.setItem("zh-my-sublets", JSON.stringify(myTokens)); } catch {} };

const $ = (id) => document.getElementById(id);

function overlapDays(p, start, end) {
  const s = start || p.start, e = end || p.end;
  const from = s > p.start ? s : p.start;
  const to = e < p.end ? e : p.end;
  return to >= from ? Math.round((new Date(to) - new Date(from)) / 86400000) + 1 : 0;
}

function card(p, wanted) {
  const covers = wanted ? `<span class="chip ${wanted.full ? "good" : "warn"}">${wanted.full ? "Covers all your dates" : `Covers ${wanted.days} of your days`}</span>` : "";
  const mine = myTokens[p.id];
  return `
    <article class="listing sublet">
      <div class="price">${money(p.rent)}<span class="per"> /mo</span></div>
      <div class="addr">${escapeHtml(p.title)}</div>
      <div class="dates">${niceDate(p.start)} → ${niceDate(p.end)}</div>
      <div class="small">${escapeHtml(p.address)}</div>
      <div class="facts">
        <span class="chip">${escapeHtml(p.beds || "Room")}</span>
        ${p.furnished ? '<span class="chip">Furnished</span>' : ""}
        ${p.utilities ? '<span class="chip">Utilities included</span>' : ""}
        ${covers}
      </div>
      ${p.description ? `<p class="small" style="margin:0">${escapeHtml(p.description)}</p>` : ""}
      <div class="contact">
        <a href="mailto:${escapeHtml(p.email)}?subject=${encodeURIComponent("Your sublet on Zag Housing: " + p.title)}">${escapeHtml(p.email)}</a>
        ${p.verified ? '<span class="verified">✓ Verified Gonzaga</span>' : ""}
        <div class="small muted">Posted ${niceDate(p.posted)}</div>
      </div>
      ${mine ? `<div class="actions"><button class="small danger" data-delete="${escapeHtml(p.id)}">Remove my post</button></div>` : ""}
    </article>`;
}

function render() {
  const start = $("need-start").value, end = $("need-end").value;
  const max = +$("need-max").value || Infinity;
  const wantedDays = start && end && end >= start ? Math.round((new Date(end) - new Date(start)) / 86400000) + 1 : null;

  let rows = posts
    .filter((p) => p.rent <= max)
    .map((p) => {
      if (!start && !end) return { p, w: null };
      const days = overlapDays(p, start, end);
      return days ? { p, w: { days, full: wantedDays != null && days >= wantedDays } } : null;
    })
    .filter(Boolean);
  rows.sort((a, b) => (b.w?.days || 0) - (a.w?.days || 0) || a.p.start.localeCompare(b.p.start));

  $("count").textContent = (start || end)
    ? `${rows.length} sublet${rows.length === 1 ? "" : "s"} overlap your dates`
    : `${rows.length} active sublet${rows.length === 1 ? "" : "s"}`;
  $("results").innerHTML = rows.map(({ p, w }) => card(p, w)).join("") ||
    '<p class="muted" style="grid-column:1/-1">No sublets match yet. Check back, since new posts show up right away.</p>';
}

async function load() {
  try {
    const res = await fetch("api/sublets", { cache: "no-store" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "The sublet board isn't available right now.");
    posts = data.posts || [];
    $("offline").classList.add("hidden");
  } catch (err) {
    posts = [];
    $("offline").textContent = err.message.includes("fetch") ? "The sublet board isn't available right now." : err.message;
    $("offline").classList.remove("hidden");
  }
  render();
}

function showMsg(text, kind) {
  const el = $("post-msg");
  el.textContent = text;
  el.className = `notice ${kind}`;
}

$("post-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = e.submitter || e.target.querySelector("button[type=submit]");
  btn.disabled = true;
  const body = {
    title: $("p-title").value, address: $("p-address").value, rent: $("p-rent").value,
    start: $("p-start").value, end: $("p-end").value, beds: $("p-beds").value,
    description: $("p-desc").value, email: $("p-email").value,
    furnished: $("p-furnished").checked, utilities: $("p-utilities").checked,
  };
  try {
    const res = await fetch("api/sublets", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Couldn't post. Try again.");
    myTokens[data.post.id] = data.token;
    saveTokens();
    e.target.reset();
    showMsg("Posted! It's live on the board now. You can remove it from this browser any time.", "good");
    await load();
  } catch (err) {
    showMsg(err.message, "bad");
  } finally {
    btn.disabled = false;
  }
});

$("results").addEventListener("click", async (e) => {
  const btn = e.target.closest("[data-delete]");
  if (!btn) return;
  const id = btn.dataset.delete;
  btn.disabled = true;
  const res = await fetch(`api/sublets?id=${encodeURIComponent(id)}&token=${encodeURIComponent(myTokens[id] || "")}`, { method: "DELETE" });
  if (res.ok || res.status === 404) {
    delete myTokens[id];
    saveTokens();
    await load();
  } else {
    btn.disabled = false;
    btn.textContent = "Couldn't remove. Try again";
  }
});

for (const id of ["need-start", "need-end", "need-max"]) $(id).addEventListener("input", render);
$("clear").addEventListener("click", () => {
  $("need-start").value = $("need-end").value = $("need-max").value = "";
  render();
});

load();
