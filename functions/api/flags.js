// Cloudflare Pages Function: /api/flags
// Students tap "Already rented?" on a listing. After 3 reports the listing is hidden
// until the next daily update confirms it again (or removes it).
// Uses the same KV namespace as the sublet board (SUBLETS). Reports expire after 14 days.
//   GET  /api/flags          → { counts: { listingId: n, ... } }
//   POST /api/flags {id}     → adds one report

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });

export async function onRequestGet({ env }) {
  if (!env.SUBLETS) return json({ counts: {} });
  const list = await env.SUBLETS.list({ prefix: "flag:", limit: 1000 });
  const counts = {};
  for (const k of list.keys) counts[k.name.slice(5)] = k.metadata?.n || 1;
  return json({ counts });
}

export async function onRequestPost({ request, env }) {
  if (!env.SUBLETS) return json({ error: "Reports aren't connected yet." }, 503);
  let body;
  try { body = await request.json(); } catch { return json({ error: "Bad request." }, 400); }
  const id = String(body.id || "").slice(0, 120);
  if (!/^[\w\-.,]+$/.test(id)) return json({ error: "Bad listing id." }, 400);
  const key = `flag:${id}`;
  const current = await env.SUBLETS.getWithMetadata(key);
  const n = (current?.metadata?.n || 0) + 1;
  await env.SUBLETS.put(key, String(n), { metadata: { n }, expirationTtl: 14 * 86400 });
  return json({ id, n });
}
