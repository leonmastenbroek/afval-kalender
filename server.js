// Kliko — kleine Node-server zonder dependencies (Docker/Synology en lokaal testen).
// Serveert de statische app uit ./public en biedt /api/ophaaldata aan.
// De ophaallogica staat in lib/ophaaldata.js en wordt gedeeld met de Cloudflare Worker (src/worker.js).

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { configure, ophaaldata } from "./lib/ophaaldata.js";

export { parseMijnAfvalwijzer } from "./lib/ophaaldata.js";

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = join(fileURLToPath(new URL(".", import.meta.url)), "public");
const CACHE_MAX = 500;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json; charset=utf-8",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "geolocation=(self)",
};

// In-memory cache per adres (max CACHE_MAX, oudste eruit).
const cache = new Map();
const store = {
  get: (key) => cache.get(key),
  set: (key, entry) => {
    if (cache.size >= CACHE_MAX && !cache.has(key)) cache.delete(cache.keys().next().value);
    cache.set(key, entry);
  },
};

configure(process.env);

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SECURITY_HEADERS });
  res.end(JSON.stringify(body));
}

async function handleStatic(req, res, url) {
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith("/")) pathname += "index.html";
  const filePath = normalize(join(PUBLIC_DIR, pathname));
  // _headers is configuratie voor Cloudflare, geen bestand voor bezoekers
  if (!filePath.startsWith(PUBLIC_DIR) || pathname === "/_headers") {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
    return res.end("Niet gevonden");
  }
  try {
    const body = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": MIME[extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache",
      ...SECURITY_HEADERS,
    });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS });
    res.end("Niet gevonden");
  }
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD", ...SECURITY_HEADERS });
    return res.end();
  }
  if (url.pathname === "/api/ophaaldata") {
    const { status, body } = await ophaaldata(url.searchParams, store);
    return sendJson(res, status, body);
  }
  if (url.pathname === "/healthz") return sendJson(res, 200, { ok: true });
  return handleStatic(req, res, url);
});

if (process.argv[1] && fileURLToPath(import.meta.url) === normalize(process.argv[1])) {
  server.listen(PORT, () => console.log(`Kliko luistert op poort ${PORT}`));
}
