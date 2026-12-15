// Cloudflare Pages Function: /api/sublets
// Stores sublet posts in a Cloudflare KV namespace bound as SUBLETS.
//   GET    /api/sublets            → active posts (expired ones disappear automatically)
//   POST   /api/sublets            → create a post (Gonzaga email required)
//   DELETE /api/sublets?id=&token= → remove your own post
//
// If Cloudflare Access protects this site, the verified Gonzaga email comes from the
// Cf-Access-Authenticated-User-Email header and posts show as "Verified".

const DEFAULT_DOMAINS = ["zagmail.gonzaga.edu", "gonzaga.edu", "lawschool.gonzaga.edu"];
const DAY = 86400;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

function allowedDomains(env) {
  return env.ALLOWED_DOMAINS ? env.ALLOWED_DOMAINS.split(",").map((d) => d.trim().toLowerCase()) : DEFAULT_DOMAINS;
}

function isGonzagaEmail(email, env) {
  const m = /^[^\s@]+@([^\s@]+)$/.exec(String(email || "").trim().toLowerCase());
  return !!m && allowedDomains(env).includes(m[1]);
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(new Date(s + "T00:00:00Z"));

function notConnected() {
  return json({ error: "The sublet board isn't connected to storage yet. Check that the SUBLETS KV binding in wrangler.jsonc deployed." }, 503);
}

// All public posts are also kept together under one key, so the board loads with a single read
// instead of one read per post.
const INDEX = "sublets:index";

async function readIndex(env) {
  const idx = await env.SUBLETS.get(INDEX, "json");
  if (idx) return idx;
  // First run (or index missing): rebuild it from the individual posts.
  const list = await env.SUBLETS.list({ prefix: "sublet:", limit: 1000 });
  const posts = (await Promise.all(list.keys.map((k) => env.SUBLETS.get(k.name, "json"))))
    .filter(Boolean)
    .map(({ tokenHash, ...pub }) => pub);
  await env.SUBLETS.put(INDEX, JSON.stringify(posts));
  return posts;
}

async function writeIndex(env, posts) {
  const today = new Date().toISOString().slice(0, 10);
  await env.SUBLETS.put(INDEX, JSON.stringify(posts.filter((p) => p.end >= today)));
}

export async function onRequestGet({ env }) {
  if (!env.SUBLETS) return notConnected();
  const today = new Date().toISOString().slice(0, 10);
  const posts = (await readIndex(env))
    .filter((p) => p && p.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start));
  return json({ posts });
}

export async function onRequestPost({ request, env }) {
  if (!env.SUBLETS) return notConnected();
  let body;
  try { body = await request.json(); } catch { return json({ error: "Send the form as JSON." }, 400); }

  const accessEmail = request.headers.get("Cf-Access-Authenticated-User-Email");
  const email = clean(accessEmail || body.email, 120).toLowerCase();
  if (!isGonzagaEmail(email, env)) return json({ error: "Use your Gonzaga email (@zagmail.gonzaga.edu)." }, 400);

  const post = {
    id: crypto.randomUUID(),
    title: clean(body.title, 80),
    address: clean(body.address, 120),
    rent: Math.round(Number(body.rent)),
    start: clean(body.start, 10),
    end: clean(body.end, 10),
    beds: clean(body.beds, 20),
    furnished: !!body.furnished,
    utilities: !!body.utilities,
    description: clean(body.description, 800),
    email,
    verified: !!accessEmail,
    posted: new Date().toISOString().slice(0, 10),
  };

  const today = new Date().toISOString().slice(0, 10);
  if (!post.title) return json({ error: "Add a short title." }, 400);
  if (!post.address) return json({ error: "Add the street address (or the block, like '1000 block of E Sharp')." }, 400);
  if (!Number.isFinite(post.rent) || post.rent < 0 || post.rent > 10000) return json({ error: "Rent should be a monthly amount in dollars." }, 400);
  if (!isDate(post.start) || !isDate(post.end)) return json({ error: "Pick a start and end date." }, 400);
  if (post.end < post.start) return json({ error: "The end date is before the start date." }, 400);
  if (post.end < today) return json({ error: "That sublet has already ended." }, 400);

  const token = crypto.randomUUID();
  const record = { ...post, tokenHash: await sha256(token) };
  // Delete automatically a week after the sublet ends.
  const secondsLeft = Math.ceil((new Date(post.end + "T00:00:00Z") - Date.now()) / 1000) + 7 * DAY;
  await env.SUBLETS.put(`sublet:${post.id}`, JSON.stringify(record), { expirationTtl: Math.max(secondsLeft, 3600) });
  await writeIndex(env, [...(await readIndex(env)).filter((p) => p.id !== post.id), post]);
  return json({ post, token }, 201);
}

export async function onRequestDelete({ request, env }) {
  if (!env.SUBLETS) return notConnected();
  const url = new URL(request.url);
  const id = clean(url.searchParams.get("id"), 60);
  const token = clean(url.searchParams.get("token"), 60);
  const record = id ? await env.SUBLETS.get(`sublet:${id}`, "json") : null;
  if (!record) return json({ error: "Post not found." }, 404);
  if (!token || (await sha256(token)) !== record.tokenHash) return json({ error: "You can only remove your own post." }, 403);
  await env.SUBLETS.delete(`sublet:${id}`);
  await writeIndex(env, (await readIndex(env)).filter((p) => p.id !== id));
  return json({ ok: true });
}
