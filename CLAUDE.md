# Kliko — project notes for Claude Code

Dutch-language, responsive single-page app showing which waste containers (kliko's) are collected this week for an address. Sibling of `../dipfixer` (Zonstand) and shares its visual style (paper background, Manrope/DM Sans, cards).

## Structure

- `public/index.html`, `public/styles.css`, `public/app.js` — vanilla frontend, no build step.
- `lib/ophaaldata.js` — all pickup logic (scrapers, parsing, fallback, `ophaaldata(searchParams, store)` → `{status, body}`). Web APIs only (fetch, URL, AbortSignal): it must run both in Node and in a Cloudflare Worker, so no `node:` imports and no `process.env` (config comes in via `configure(env)`).
- `src/worker.js` — Cloudflare Worker (primary hosting). Handles only `/api/*` and `/healthz` (`run_worker_first` in `wrangler.jsonc`); `public/` is served as static assets by Cloudflare. Cache = isolate memory + Cloudflare Cache API (`caches.default`, kept 7 days so stale data can be served; freshness is still 6 h via `at`).
- `server.js` — dependency-free Node server (ESM) for Docker/Synology and local use. Serves `public/` and `GET /api/ophaaldata?postcode=&huisnummer=&toevoeging=&gemeente=&straat=&plaats=`, plus `/healthz`, using `lib/ophaaldata.js`.
- `wrangler.jsonc` — Worker config (`vars.BINABLE_FALLBACK`); `BINABLE_API_KEY` is a secret (dashboard or `npx wrangler secret put BINABLE_API_KEY`). `public/_headers` — security headers for static files on Cloudflare (not served; `server.js` 404s it).
- `public/aj-afvalman.svg` (son Arthur, "AJ") and `public/dochter-personage.svg` (daughter Annabel) — cartoons of the user's children on the same rig: animatable groups `<prefix>-leg-left`, `<prefix>-arm-right`, … with `data-pivot`. Listed in `COLLECTORS` in `app.js`; they take turns (`takeTurn`, next one kept in localStorage `kliko-collector`). Clicking a `.curb-bin` (a `<button>`) runs `pickupBin`: the SVG is fetched once and inlined as `#arthur` / `#annabel` (`.collector`) in `.hero-art`, walks in (Web Animations API + CSS classes `is-walking` / `is-pulling`, matched with `[id$="-leg-left"]`; `collectorLayer` turns `data-pivot` into `transform-origin` in viewBox px), tilts the bin, both leave to the right, then the bin rolls back after ~2.6 s. `renderWeek` calls `cancelPickup()`. Reduced motion: the bin just fades out and back.
- App icon: `public/icon.svg` (AJ's head copied from `aj-afvalman.svg`, peeking out of a green kliko, content inside the 80 % maskable safe zone), rendered to `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180) with headless Chrome. `manifest.webmanifest` + Apple meta tags in `index.html`. Re-render the PNGs after changing `icon.svg`.
- `Dockerfile` (node:22-alpine, runs as `node`, copies `lib/`), `compose.yaml` (service `kliko`, host port 8081 → 3000; 8080 is used by Zonstand). Alternative to Cloudflare; keep it working.

## Data

- Addresses: PDOK Locatieserver v3_1 (`suggest`, `lookup`, `free`, `reverse`), called from the browser (CORS allowed, no key). Toevoeging = `huisletter` + `huisnummertoevoeging`.
- Pickups: server scrapes the public page `https://www.mijnafvalwijzer.nl/nl/<postcode>/<huisnummer>/<toevoeging>/`. Unknown addresses redirect to `/error` (404) → `supported: false`. Parsing: split on `id="jaar-YYYY"`, then match `<p class="TYPE text-left…"><span class="span-line-break">dag DD maand</span>…<span class="afvaldescr…">Label</span>`. Duplicates are removed by date+type. If the site markup changes, `parseMijnAfvalwijzer` is the place to fix.
- Do not use the mijnafvalwijzer app API key; use only the public page.
- Burgerportaal (AfvalThuis/Tilburg, Goirle, Breda, Moerdijk, Groningen, Utrecht, Assen, Nijkerk, BAR): chosen when the `gemeente` query param (PDOK `gemeentenaam`, sent by the frontend) is in `BURGERPORTAAL_ORGS`. Flow: anonymous Firebase sign-up with Burgerportaal's public web key (override via `BURGERPORTAAL_API_KEY`) → id token (cached ~55 min, retried once on 401/403) → `/organisations/<org>/address?zipcode=&housenumber=` → `/address/<id>/calendar` (`collectionDate`, `fraction`). Test address: `5057DB 12` (Berkel-Enschot, Tilburg).
- Reinis (gemeente `voorne aan zee`, `nissewaard`; set `REINIS_GEMEENTEN`): no open API. POST `https://reinis.nl/postcode?next=%2Fkalender` with header `Next-Action: <id>`, `Content-Type: text/plain`, body `[{"postcode","huisnummer","toev"}]` → RSC line `1:{"ok":true}` or `{"ok":false,"error":"ADDRESS_NOT_FOUND"…}` plus `scoop_*` cookies → GET `/kalender` with those cookies; dates are escaped JSON `"date":"…","streamId":"gft|opk|rest|pmd"`. The action id (`ensureAnonSessionAction`) changes per Reinis deploy: discovered from `/postcode` JS chunks, re-discovered once on failure, override with `REINIS_ACTION_ID`. Test address: `3221AG 1A` (Hellevoetsluis), `3201AA 1` (Spijkenisse).
- binable.app fallback (`fetchBinable`): used when the primary source returns `supported: false` or throws. `POST https://binable.app/api/fetch` `{street, houseNumber, zip, city, country:"NL"}`, header `Authorization: ApiKey <BINABLE_API_KEY>` (optional key, higher rate limit). 400 = no provider, 404 = provider without data. Response `collections.<type>.dates[]` with types `residualWaste`, `bio`, `paper`, `reusableMaterials`, … mapped to Dutch types in `BINABLE_TYPES`. Needs `straat` + `plaats` query params (PDOK `straatnaam`, `woonplaatsnaam`, sent by the frontend). `BINABLE_FALLBACK=off` disables it. Config via `.env` → `compose.yaml` (Docker), `.env` is also read by `wrangler dev`; on Cloudflare via `vars` + secrets.
- Cache per address for 6 hours (Node: in-memory, max 500; Worker: memory + Cache API). If upstream fails, stale cache is served with `stale: true`.
- Client cache (localStorage): `kliko-address` (chosen address; skips the geolocation prompt on later visits) and `kliko-pickups` (last API response for that address, reused for 6 h, shown immediately and as fallback when the API fails).
- Duo bins (Burgerportaal types like `papier-pmd`, `rest-gfte`) are drawn as two-colour kliko's via `color2` in `wasteInfo`.
- Waste type → name/colour/tip mapping is `WASTE_TYPES` in `app.js` (matched against type code + label).

## Checks

```sh
npm run check            # node --check on server.js, lib/, src/worker.js, public/app.js
npx wrangler deploy --dry-run
npm run dev              # Worker locally (wrangler dev, http://localhost:8787)
node server.js           # Node server locally (http://localhost:3000)
docker compose config && docker compose build
```

Deploy: push to GitHub → Cloudflare Workers Builds runs `npx wrangler deploy` (no build step). Manual: `npm run deploy`. Workers free plan: 10 ms CPU per request (network wait does not count; parsing the ~1.4 MB mijnafvalwijzer page costs ~1.3 ms) and 50 subrequests per request (Reinis action discovery fetches several JS chunks).

Test address on mijnafvalwijzer: `5081CV 12` (Hilvarenbeek). Respect `prefers-reduced-motion` when adding animation.
