// Cloudflare Worker entry point.
// Website files in public/ are served automatically as static assets.
// Requests to /api/* come here and are handed to the same handlers in functions/api/.

import * as sublets from "../functions/api/sublets.js";
import * as flags from "../functions/api/flags.js";

const routes = { "/api/sublets": sublets, "/api/flags": flags };
const handlerName = { GET: "onRequestGet", POST: "onRequestPost", DELETE: "onRequestDelete" };

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const mod = routes[url.pathname.replace(/\/$/, "")];
    if (mod) {
      const fn = mod[handlerName[request.method]];
      if (!fn) return new Response("Method not allowed", { status: 405 });
      return fn({ request, env, ctx });
    }
    return env.ASSETS.fetch(request);
  },
};
