# Kliko — project notes for Claude Code

Dutch-language, responsive single-page app showing which waste containers (kliko's) are collected this week for an address. Sibling of `../dipfixer` (Zonstand) and shares its visual style (paper background, Manrope/DM Sans, cards). Hosted on Cloudflare (Worker with static assets, or Pages + Functions); custom domain `afval.netvelop.nl`. Repo: `leonmastenbroek/afval-kalender`.

## Commands

```sh
npm run dev        # Worker locally in the Cloudflare runtime (wrangler dev), http://localhost:8787; reads .env
npm run build      # = npm run check: node --check on all JS (no bundling, nothing to compile)
npm run deploy     # wrangler deploy (normally Cloudflare deploys on push to main)
npx wrangler pages dev public   # Pages mode locally (uses functions/)
npx wrangler deploy --dry-run   # validate wrangler.jsonc + Worker bundle
```

There are no tests. Verify changes with `npm run check` and by calling the API on `npm run dev` with the test addresses below. Node 22 (`.node-version`).

## Structure

- `public/index.html`, `public/styles.css`, `public/app.js` — vanilla frontend, no build step.
- `lib/ophaaldata.js` — all pickup logic (scrapers, parsing, fallback, `ophaaldata(searchParams, store)` → `{status, body}`). Web APIs only (fetch, URL, AbortSignal): it runs in the Cloudflare Worker and in Pages Functions, so no `node:` imports and no `process.env` (config comes in via `configure(env)`, once per isolate). Module-level state (`bpAuth`, `reinisActionId`) lives per isolate.
- `src/worker.js` — Cloudflare Worker (the only backend; there is no Docker/Node server). Handles only `/api/*` and `/healthz` (`run_worker_first` in `wrangler.jsonc`); `public/` is served as static assets by Cloudflare. Cache = isolate memory + Cloudflare Cache API (`caches.default`, kept 7 days so stale data can be served; freshness is still 6 h via `at`).
- `functions/` — Cloudflare Pages Functions (`/api/ophaaldata`, `/healthz`), thin wrappers around `handleOphaaldata`/`json` from `src/worker.js`, used only when the repo is connected as a Pages project (build output dir `public`).
- API: `GET /api/ophaaldata?postcode=&huisnummer=&toevoeging=&gemeente=&straat=&plaats=` and `GET /healthz`.
- `wrangler.jsonc` — Worker config (`vars.BINABLE_FALLBACK`); `BINABLE_API_KEY` is a secret (dashboard or `npx wrangler secret put BINABLE_API_KEY`). `public/_headers` — security headers for static files on Cloudflare (parsed by Cloudflare, not served), including the CSP: a new external host in the frontend must be added there. API responses get theirs from `SECURITY_HEADERS` in `src/worker.js`.
- `public/aj-afvalman.svg` (son Arthur, "AJ") and `public/dochter-personage.svg` (daughter Annabel), cartoons of the user's children, `public/vrouw-personage.svg` (Sabine, an adult woman) and `public/papa-personage.svg` (Leon, the dad) — all on the same rig: animatable groups `<prefix>-leg-left`, `<prefix>-arm-right`, … with `data-pivot`. Listed in `COLLECTORS` in `app.js`; they take turns (`takeTurn`, next one kept in localStorage `kliko-collector`). Clicking a `.curb-bin` (a `<button>`) runs `pickupBin`: the SVG is fetched once and inlined as `#arthur` / `#annabel` / `#sabine` / `#leon` (`.collector`) in `.hero-art`, walks in (Web Animations API + CSS classes `is-walking` / `is-pulling`, matched with `[id$="-leg-left"]`; `collectorLayer` turns `data-pivot` into `transform-origin` in viewBox px), tilts the bin, both leave to the right, then the bin rolls back after ~2.6 s. `renderWeek` calls `cancelPickup()`. The padding on `.collector` keeps the outstretched hand inside the box: WebKit (Safari) clips a filtered element to its box, so do not remove it. Reduced motion: the bin just fades out and back.
- `public/themes.js` + `public/themes.css` — holiday themes, loaded before `app.js`. `THEMES` holds per theme the period/feast dates (fixed, Easter-based or nth Sunday), greeting, bin hat/badge, particles and street SVG; colours are CSS variables (`--deep`, `--accent`, `--dot`, `--sky-*`) per `[data-theme]`, defaults in `:root` in `styles.css`. `render()` calls `applyTheme()`; on overlap the feast day itself beats another theme's run-up, then list order. Preview with `?thema=<key>`, disable with `?thema=geen`. Only x ≈ 330–870 of the street viewBox is visible on phones. `--deep` carries small light text: keep contrast with `#d5c9b2` ≥ 4.5. Dodenherdenking stays sober (flag at half-mast, no hats or particles). A hat enlarges the bin's viewBox (Safari clips filtered elements), so size things from the bin's width, not its height.
- Footer: "Powered by NetVelop" linking to `https://netvelop.nl`, with `public/netvelop-logo.webp` (colour logo, transparent, for light backgrounds). Below it "Jouw privacy" (opens `<dialog id="privacy">`, a plain-language version of the README privacy statement for non-technical visitors, with "Wis mijn gegevens" → `eraseData`: clears every localStorage key and resets the page; add new keys there) and a link to the GitHub repo. Data sources are deliberately not listed there.
- SEO: head tags, canonical and JSON-LD (WebSite, WebApplication) are static in `index.html`; keep the title ≤ 60 and the description (also `og:` and JSON-LD) 100–150 characters. The FAQ is one collapsed `<details>` above the footer, deliberately low-key, and static HTML so search engines read it without JavaScript: only claim what is true, and only name municipalities that were tested. `robots.txt`, `sitemap.xml`, `og-image.png` (1200×630) and `404.html` (`not_found_handling` in `wrangler.jsonc`; root-relative URLs) are plain files in `public/`. `llms.txt` describes the app and its maker for AI agents: update it when features, sources, tested municipalities or privacy change, and keep the maker's e-mail address out. The canonical host is `https://afval.netvelop.nl/`.
- Fonts are self-hosted in `public/fonts/` (latin subset, from `@fontsource-variable`), cached immutable via `_headers`: use a new file name for a new version. Small grey text uses `--muted` (contrast ≥ 4.5 on `--paper`).
- App icon: `public/icon.svg` (AJ's head copied from `aj-afvalman.svg`, peeking out of a green kliko, content inside the 80 % maskable safe zone), rendered to `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` (180) with headless Chrome. `manifest.webmanifest` + Apple meta tags in `index.html`. Re-render the PNGs after changing `icon.svg`.

## Data

- Addresses: PDOK Locatieserver v3_1 (`suggest`, `lookup`, `free`, `reverse`), called from the browser (CORS allowed, no key). Toevoeging = `huisletter` + `huisnummertoevoeging`.
- Pickups: server scrapes the public page `https://www.mijnafvalwijzer.nl/nl/<postcode>/<huisnummer>/<toevoeging>/`. Unknown addresses redirect to `/error` (404) → `supported: false`. Parsing: split on `id="jaar-YYYY"`, then match `<p class="TYPE text-left…"><span class="span-line-break">dag DD maand</span>…<span class="afvaldescr…">Label</span>`. Duplicates are removed by date+type. If the site markup changes, `parseMijnAfvalwijzer` is the place to fix.
- Do not use the mijnafvalwijzer app API key; use only the public page.
- Burgerportaal (AfvalThuis/Tilburg, Goirle, Breda, Moerdijk, Groningen, Utrecht, Assen, Nijkerk, BAR): chosen when the `gemeente` query param (PDOK `gemeentenaam`, sent by the frontend) is in `BURGERPORTAAL_ORGS`. Flow: anonymous Firebase sign-up with Burgerportaal's public web key (override via `BURGERPORTAAL_API_KEY`) → id token (cached ~55 min, retried once on 401/403) → `/organisations/<org>/address?zipcode=&housenumber=` → `/address/<id>/calendar` (`collectionDate`, `fraction`). Test address: `5057DB 12` (Berkel-Enschot, Tilburg).
- Reinis (gemeente `voorne aan zee`, `nissewaard`; set `REINIS_GEMEENTEN`): no open API. POST `https://reinis.nl/postcode?next=%2Fkalender` with header `Next-Action: <id>`, `Content-Type: text/plain`, body `[{"postcode","huisnummer","toev"}]` → RSC line `1:{"ok":true}` or `{"ok":false,"error":"ADDRESS_NOT_FOUND"…}` plus `scoop_*` cookies → GET `/kalender` with those cookies; dates are escaped JSON `"date":"…","streamId":"gft|opk|rest|pmd"`. The action id (`ensureAnonSessionAction`) changes per Reinis deploy: discovered from `/postcode` JS chunks, re-discovered once on failure, override with `REINIS_ACTION_ID`. Test address: `3221AG 1A` (Hellevoetsluis), `3201AA 1` (Spijkenisse).
- binable.app fallback (`fetchBinable`): used when the primary source returns `supported: false` or throws. `POST https://binable.app/api/fetch` `{street, houseNumber, zip, city, country:"NL"}`, header `Authorization: ApiKey <BINABLE_API_KEY>` (optional key, higher rate limit). 400 = no provider, 404 = provider without data. Response `collections.<type>.dates[]` with types `residualWaste`, `bio`, `paper`, `reusableMaterials`, … mapped to Dutch types in `BINABLE_TYPES`. Needs `straat` + `plaats` query params (PDOK `straatnaam`, `woonplaatsnaam`, sent by the frontend). `BINABLE_FALLBACK=off` disables it. Config: locally `.env` (read by `wrangler dev`, gitignored); on Cloudflare `vars` in `wrangler.jsonc` + secret `BINABLE_API_KEY`.
- Cache per address for 6 hours (isolate memory + Cloudflare Cache API). The cache key holds everything that determines the answer (address, source, Burgerportaal org, straat, plaats): these come from the client, so leaving one out allows cache poisoning. Logs use the shorter `logKey`. If upstream fails, stale cache is served with `stale: true`.
- Client cache (localStorage): `kliko-address` (chosen address; skips the geolocation prompt on later visits) and `kliko-pickups` (last API response for that address, reused for 6 h, shown immediately and as fallback when the API fails).
- Duo bins (Burgerportaal types like `papier-pmd`, `rest-gfte`) are drawn as two-colour kliko's via `color2` in `wasteInfo`.
- Waste type → name/colour/tip mapping is `WASTE_TYPES` in `app.js` (matched against type code + label).
- Sorting guide ("Wat hoort erin?", `SORTING_GUIDE` + `sortingGuide` in `app.js`): static, national common denominator, shown as `<details>` per container; duo bins show both parts, types without an entry show nothing. Sources: VANG-HHA wel/niet-lijst gft (tea bags and coffee pads allowed since 2023), the national PMD list valid from 2026-01-01 (`vang-hha.nl/wel-lijsten`), Milieu Centraal, circulairmaterialenplan.nl (KCA). Put anything municipalities disagree on in `varies`, not in `yes`/`no`.
- Rotating tips (`TIPS`, `DUO_TIPS`, `GENERAL_TIPS` in `app.js`): shown in the "Eerstvolgende" card, a new one every 10 s (`TIP_MS`), for all bins of the next pickup day, seasonal ones (`months`) first and a general tip after every three. Paused on hover and in a hidden tab. Keep tips short (`.next-tip` reserves 4 lines) and consistent with `SORTING_GUIDE`.

## Deploy

Push to `main` on GitHub; Cloudflare builds and deploys:
- **Worker** (Workers Builds): build command `npm run build`, deploy command `npx wrangler deploy`. Uses `src/worker.js` + `wrangler.jsonc`.
- **Pages**: build command `npm run build`, build output directory `public`. Uses `functions/`; `wrangler.jsonc` is ignored, so `BINABLE_FALLBACK` defaults to on.

Secrets are set in the Cloudflare dashboard (Settings → Variables and Secrets), never in git. Limits on the Workers free plan: 10 ms CPU per request (network wait does not count; parsing the ~1.4 MB mijnafvalwijzer page costs ~1.3 ms) and 50 subrequests per request (Reinis action discovery fetches several JS chunks). Keep new parsing cheap.

## Conventions

- UI text and code comments are in **Dutch**.
- Keep `lib/ophaaldata.js` platform-neutral (see above); Worker- and Pages-specific code goes in `src/worker.js` and `functions/`.
- Respect `prefers-reduced-motion` when adding animation (`reducedMotion` in `app.js`).
- Vanilla JS in `public/`, no framework and no build step: do not add bundlers or npm runtime dependencies (`wrangler` is the only dev dependency).
- Privacy: an address only leaves Cloudflare for the chosen source, and for binable.app only when that fallback is on. `console.error` lines include `logKey` (postcode, huisnummer, toevoeging, source) and end up in Cloudflare observability logs; do not log more than that. The README has a privacy statement (`## Privacy`) and `index.html` a plain-language one (`#privacy`): update both when storage, caching, logging or third-party requests change.

## Test addresses

mijnafvalwijzer `5081CV 12` (Hilvarenbeek), Burgerportaal `5057DB 12` (Tilburg), Reinis `3221AG 1A` (Hellevoetsluis) / `3201AA 1` (Spijkenisse).
