// Kliko — Cloudflare Worker (en gedeelde code voor de Pages Functions in functions/).
// Statische bestanden (public/) serveert Cloudflare zelf; deze Worker draait alleen voor /api/* en /healthz
// (zie run_worker_first in wrangler.jsonc). De ophaallogica staat in lib/ophaaldata.js.

import { CACHE_TTL_MS, configure, ophaaldata } from "../lib/ophaaldata.js";

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(self)",
  "Strict-Transport-Security": "max-age=31536000",
  // De API geeft alleen JSON: niets laden en nergens insluiten
  "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'",
  "X-Frame-Options": "DENY",
};

// Bewaartermijn in de Cloudflare-cache: langer dan CACHE_TTL_MS, zodat er bij een storing
// bij de bron nog een oude kalender (stale) getoond kan worden.
const KEEP_SECONDS = 7 * 24 * 60 * 60;
const MEMORY_MAX = 200;

// Laag 1: geheugen van deze isolate (snel, maar per instantie en vluchtig).
const memory = new Map();

/** Cache in twee lagen: geheugen + Cloudflare Cache API (gedeeld per datacenter). */
function createStore(ctx) {
  const cacheKey = (key) => new Request(`https://kliko-cache.internal/ophaaldata/${encodeURIComponent(key)}`);
  return {
    async get(key) {
      const hit = memory.get(key);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit;
      try {
        const response = await caches.default.match(cacheKey(key));
        if (response) {
          const entry = await response.json();
          memory.set(key, entry);
          return entry;
        }
      } catch (error) {
        console.error(`[cache] lezen mislukt: ${error.message}`);
      }
      return hit;
    },
    async set(key, entry) {
      if (memory.size >= MEMORY_MAX && !memory.has(key)) memory.delete(memory.keys().next().value);
      memory.set(key, entry);
      const response = new Response(JSON.stringify(entry), {
        headers: { "Content-Type": "application/json", "Cache-Control": `public, max-age=${KEEP_SECONDS}` },
      });
      // Wegschrijven na het antwoord, zodat de bezoeker niet hoeft te wachten
      ctx.waitUntil(caches.default.put(cacheKey(key), response).catch((error) => console.error(`[cache] schrijven mislukt: ${error.message}`)));
    },
  };
}

export function json(status, body, extra = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS, ...extra },
  });
}

/** Gedeeld door de Worker en de Pages Function (functions/api/ophaaldata.js). */
export async function handleOphaaldata(url, env, ctx) {
  configure(env);
  const { status, body } = await ophaaldata(url.searchParams, createStore(ctx));
  return json(status, body);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(null, { status: 405, headers: { Allow: "GET, HEAD", ...SECURITY_HEADERS } });
    }
    if (url.pathname === "/healthz") return json(200, { ok: true });
    if (url.pathname === "/api/ophaaldata") return handleOphaaldata(url, env, ctx);
    // Overige paden: statische bestanden uit public/
    return env.ASSETS.fetch(request);
  },
};
