// Kliko — ophaalkalender: haalt de ophaaldata bij mijnafvalwijzer.nl, Burgerportaal of Reinis op,
// met binable.app als terugvaloptie. Gebruikt door de Cloudflare Worker (src/worker.js) en de Pages Functions (functions/).
// Alleen Web-API's (fetch, URL, AbortSignal): geen Node-specifieke modules.

let configured = false;

/** Configuratie uit omgevingsvariabelen (process.env in Node, env in de Worker). Eenmalig per proces/isolate. */
export function configure(env = {}) {
  if (configured) return;
  configured = true;
  BURGERPORTAAL_KEY = env.BURGERPORTAAL_API_KEY || BURGERPORTAAL_DEFAULT_KEY;
  reinisActionId = env.REINIS_ACTION_ID || null;
  BINABLE_KEY = String(env.BINABLE_API_KEY || "").trim();
  BINABLE_ENABLED = !/^(off|false|0|nee)$/i.test(env.BINABLE_FALLBACK || "");
  if (env.REINIS_GEMEENTEN) {
    REINIS_GEMEENTEN.clear();
    for (const g of String(env.REINIS_GEMEENTEN).split(",")) if (g.trim()) REINIS_GEMEENTEN.add(g.trim().toLowerCase());
  }
}

export const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 15000;

const MONTHS = {
  januari: 1, februari: 2, maart: 3, april: 4, mei: 5, juni: 6,
  juli: 7, augustus: 8, september: 9, oktober: 10, november: 11, december: 12,
};




function decodeEntities(text) {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/\s+/g, " ")
    .trim();
}

export function parseMijnAfvalwijzer(html) {
  const pickups = new Map();
  const yearChunks = html.split(/id="jaar-/).slice(1);
  const entry = /<p class="([a-z0-9_-]+) text-left[^"]*"[^>]*>\s*<span class="span-line-break">([^<]+)<\/span>[\s\S]*?<span class="afvaldescr[^"]*"[^>]*>([^<]+)<\/span>/g;

  for (const chunk of yearChunks) {
    const year = Number(chunk.slice(0, 4));
    if (!Number.isInteger(year)) continue;
    for (const match of chunk.matchAll(entry)) {
      const [, type, dateText, label] = match;
      const dateMatch = dateText.trim().toLowerCase().match(/(\d{1,2})\s+([a-z]+)/);
      if (!dateMatch || !MONTHS[dateMatch[2]]) continue;
      const date = `${year}-${String(MONTHS[dateMatch[2]]).padStart(2, "0")}-${dateMatch[1].padStart(2, "0")}`;
      const key = `${date}|${type}`;
      if (!pickups.has(key)) pickups.set(key, { date, type, label: decodeEntities(label) });
    }
  }

  return [...pickups.values()].sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
}

async function fetchPickups(postcode, huisnummer, toevoeging) {
  const path = ["nl", postcode, huisnummer, toevoeging].filter(Boolean).map(encodeURIComponent).join("/");
  const url = `https://www.mijnafvalwijzer.nl/${path}/`;
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; kliko-overzicht/1.0)", "Accept-Language": "nl-NL,nl;q=0.9" },
    redirect: "follow",
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  // Onbekende adressen worden doorgestuurd naar /error (404).
  if (response.status === 404 || /\/error\/?$/.test(new URL(response.url).pathname)) {
    return { supported: false, pickups: [] };
  }
  if (!response.ok) throw new Error(`mijnafvalwijzer antwoordde met ${response.status}`);
  const pickups = parseMijnAfvalwijzer(await response.text());
  return { supported: pickups.length > 0, pickups };
}

/* ---------- Burgerportaal (AfvalThuis e.a.) ---------- */

// Gemeenten die Burgerportaal gebruiken → organisatie-id.
const BURGERPORTAAL_ORGS = {
  tilburg: "452048812597339353",
  goirle: "452048812597339353",
  breda: "452048812597352613",
  moerdijk: "452048812597352613",
  groningen: "452048812597326549",
  utrecht: "452048812597339479",
  assen: "138204213565303512",
  nijkerk: "138204213565304094",
  barendrecht: "138204213564933497",
  albrandswaard: "138204213564933497",
  ridderkerk: "138204213564933497",
};
// Publieke Firebase-webclientsleutel van Burgerportaal (zit ook in hun eigen web-app).
const BURGERPORTAAL_DEFAULT_KEY = "AIzaSyA6NkRqJypTfP-cjWzrZNFJzPUbBaGjOdk";
let BURGERPORTAAL_KEY = BURGERPORTAAL_DEFAULT_KEY;
const BURGERPORTAAL_API = "https://europe-west3-burgerportaal-production.cloudfunctions.net/exposed";
const BP_HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; kliko-overzicht/1.0)" };
let bpAuth = { idToken: null, refreshToken: null, expiresAt: 0 };

async function bpJson(url, init = {}) {
  const response = await fetch(url, { ...init, headers: { ...BP_HEADERS, ...init.headers }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
  if (response.status === 204) return [];
  if (!response.ok) {
    const error = new Error(`Burgerportaal antwoordde met ${response.status}`);
    error.status = response.status;
    throw error;
  }
  const text = await response.text();
  return text.trim() ? JSON.parse(text) : [];
}

async function burgerportaalToken(forceNew = false) {
  if (!forceNew && bpAuth.idToken && Date.now() < bpAuth.expiresAt) return bpAuth.idToken;
  if (forceNew || !bpAuth.refreshToken) {
    const signup = await bpJson(`https://www.googleapis.com/identitytoolkit/v3/relyingparty/signupNewUser?key=${BURGERPORTAAL_KEY}`, { method: "POST" });
    bpAuth.refreshToken = signup.refreshToken;
  }
  const token = await bpJson(`https://securetoken.googleapis.com/v1/token?key=${BURGERPORTAAL_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: bpAuth.refreshToken }),
  });
  bpAuth = { idToken: token.id_token, refreshToken: token.refresh_token || bpAuth.refreshToken, expiresAt: Date.now() + (Number(token.expires_in || 3600) - 300) * 1000 };
  return bpAuth.idToken;
}

const BP_LABELS = { rest: "Restafval", gft: "GFT", gfte: "GFT", papier: "Papier en karton", pmd: "PMD", pbd: "PMD", kerstbo: "Kerstbomen", textiel: "Textiel", glas: "Glas" };

function burgerportaalLabel(type) {
  const parts = type.split("-").filter(Boolean);
  const names = parts.map((p) => BP_LABELS[p] || p.charAt(0).toUpperCase() + p.slice(1));
  return parts.length > 1 ? `${names.join(" + ")} (duobak)` : names[0];
}

async function fetchBurgerportaal(orgId, postcode, huisnummer, toevoeging, retried = false) {
  try {
    const authorization = await burgerportaalToken(retried);
    const base = `${BURGERPORTAAL_API}/organisations/${orgId}/address`;
    const addresses = await bpJson(`${base}?zipcode=${postcode}&housenumber=${huisnummer}`, { headers: { authorization } });
    const match = toevoeging
      ? addresses.find((a) => String(a.addition || "").replace(/[\s-]+/g, "").toUpperCase() === toevoeging)
      : addresses.find((a) => !a.addition) || addresses[0];
    if (!match?.addressId) return { supported: false, pickups: [] };

    const calendar = await bpJson(`${base}/${match.addressId}/calendar`, { headers: { authorization } });
    const seen = new Set();
    const pickups = [];
    for (const item of calendar) {
      const date = String(item.collectionDate || "").slice(0, 10);
      const fraction = String(item.fraction || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !fraction) continue;
      const type = fraction.toLowerCase();
      if (seen.has(`${date}|${type}`)) continue;
      seen.add(`${date}|${type}`);
      pickups.push({ date, type, label: burgerportaalLabel(type) });
    }
    pickups.sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
    return { supported: pickups.length > 0, pickups };
  } catch (error) {
    if (!retried && (error.status === 401 || error.status === 403)) return fetchBurgerportaal(orgId, postcode, huisnummer, toevoeging, true);
    throw error;
  }
}

/* ---------- Reinis (Voorne aan Zee, Nissewaard) ---------- */

// Reinis heeft geen open API: de site (Next.js) zet het adres via een server action
// in een sessiecookie en rendert daarna /kalender met de ophaaldata erin.
const REINIS_GEMEENTEN = new Set(["voorne aan zee", "nissewaard"]);
const REINIS_URL = "https://reinis.nl";
const REINIS_UNSUPPORTED = new Set(["INVALID_POSTCODE", "INVALID_HUISNUMMER", "ADDRESS_NOT_FOUND", "ADDRESS_OUT_OF_REGION", "ADDRESS_FORBIDDEN", "ADDRESS_NO_TENANT"]);
const REINIS_LABELS = { gft: "GFT", opk: "Papier en karton", papier: "Papier en karton", rest: "Restafval", pmd: "PMD", glas: "Glas", textiel: "Textiel" };
const REINIS_HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; kliko-overzicht/1.0)", "Accept-Language": "nl-NL,nl;q=0.9" };
let reinisActionId = null;

async function reinisFetch(path, init = {}) {
  return fetch(`${REINIS_URL}${path}`, { ...init, headers: { ...REINIS_HEADERS, ...init.headers }, signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS) });
}

// Het id van de server action verandert bij elke nieuwe versie van hun site: zoek het op in de JS-bundels.
async function reinisDiscoverAction() {
  const html = await (await reinisFetch("/postcode")).text();
  const chunks = [...new Set(html.match(/\/_next\/static\/chunks\/[^"?\s]+\.js/g) || [])];
  for (const chunk of chunks) {
    const js = await (await reinisFetch(chunk)).text();
    const match = js.match(/"([0-9a-f]{30,})"[^"]{0,120}"ensureAnonSessionAction"/);
    if (match) return match[1];
  }
  throw new Error("Reinis: server action niet gevonden");
}

async function fetchReinis(postcode, huisnummer, toevoeging, retried = false) {
  if (!reinisActionId || retried) reinisActionId = await reinisDiscoverAction();
  const response = await reinisFetch("/postcode?next=%2Fkalender", {
    method: "POST",
    headers: { "Next-Action": reinisActionId, Accept: "text/x-component", Origin: REINIS_URL, "Content-Type": "text/plain;charset=UTF-8" },
    body: JSON.stringify([{ postcode, huisnummer, ...(toevoeging ? { toev: toevoeging } : {}) }]),
  });
  const text = await response.text();
  const resultLine = text.match(/^1:(\{.*\})\s*$/m);
  if (!response.ok || !resultLine) {
    if (!retried) return fetchReinis(postcode, huisnummer, toevoeging, true);
    throw new Error(`Reinis antwoordde met ${response.status}`);
  }
  const result = JSON.parse(resultLine[1]);
  if (!result.ok) {
    if (REINIS_UNSUPPORTED.has(result.error)) return { supported: false, pickups: [] };
    throw new Error(`Reinis: ${result.error || "onbekende fout"}`);
  }

  const cookie = response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const calendar = await reinisFetch("/kalender", { headers: { Cookie: cookie }, redirect: "manual" });
  if (!calendar.ok) throw new Error(`Reinis-kalender antwoordde met ${calendar.status}`);
  const html = await calendar.text();

  // De data staat als (geëscapete) JSON in de pagina: {"date":"2026-12-21","streamId":"rest",…}
  const entry = /\\?"date\\?":\\?"(\d{4}-\d{2}-\d{2})\\?",\\?"streamId\\?":\\?"([\w-]+)\\?"/g;
  const seen = new Set();
  const pickups = [];
  for (const [, date, stream] of html.matchAll(entry)) {
    const type = stream.toLowerCase();
    if (seen.has(`${date}|${type}`)) continue;
    seen.add(`${date}|${type}`);
    pickups.push({ date, type, label: REINIS_LABELS[type] || type.charAt(0).toUpperCase() + type.slice(1) });
  }
  pickups.sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
  return { supported: pickups.length > 0, pickups };
}

/* ---------- binable.app (terugvaloptie) ---------- */

// Wordt gebruikt als de eigen bron geen kalender vindt of niet bereikbaar is.
// Een API-sleutel (BINABLE_API_KEY) is optioneel en geeft een ruimere rate limit.
// Zet BINABLE_FALLBACK=off om adressen nooit naar binable.app te sturen.
let BINABLE_KEY = "";
let BINABLE_ENABLED = true;
const BINABLE_TYPES = {
  residualWaste: ["restafval", "Restafval"],
  residualWasteLessFrequent: ["restafval", "Restafval"],
  residualWasteContainer: ["restafvalcontainer", "Restafval (container)"],
  residualWasteContainerLessFrequent: ["restafvalcontainer", "Restafval (container)"],
  bio: ["gft", "GFT"],
  paper: ["papier", "Papier en karton"],
  reusableMaterials: ["pmd", "PMD"],
  glassContainer: ["glas", "Glas"],
  christmasTree: ["kerstbomen", "Kerstbomen"],
  toxic: ["kca", "Klein chemisch afval"],
  diaper: ["luiers", "Luiers"],
  hedgeTreeTrimming: ["snoeiafval", "Snoeiafval"],
};

async function fetchBinable({ postcode, huisnummer, toevoeging, straat, plaats }) {
  if (straat.length < 3 || plaats.length < 3) return { supported: false, pickups: [] };
  const response = await fetch("https://binable.app/api/fetch", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": "kliko-overzicht/1.0",
      ...(BINABLE_KEY ? { Authorization: `ApiKey ${BINABLE_KEY}` } : {}),
    },
    body: JSON.stringify({ street: straat, houseNumber: `${huisnummer}${toevoeging}`.slice(0, 10), zip: postcode, city: plaats, country: "NL" }),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS * 2),
  });
  // 400: geen bron voor dit adres; 404: bron gevonden maar geen data.
  if (response.status === 400 || response.status === 404) return { supported: false, pickups: [] };
  if (response.status === 401) throw new Error("binable.app: API-sleutel ontbreekt of is ongeldig");
  if (!response.ok) throw new Error(`binable.app antwoordde met ${response.status}`);
  const data = await response.json();
  if (data.empty) return { supported: false, pickups: [] };

  const collections = data.collections || data;
  const seen = new Set();
  const pickups = [];
  for (const [key, [type, label]] of Object.entries(BINABLE_TYPES)) {
    for (const date of collections[key]?.dates || []) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || seen.has(`${date}|${type}`)) continue;
      seen.add(`${date}|${type}`);
      pickups.push({ date, type, label });
    }
  }
  pickups.sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type));
  return { supported: pickups.length > 0, pickups, provider: data.provider?.name || null };
}


/* ---------- API ---------- */

/**
 * Afhandeling van GET /api/ophaaldata.
 * `store` is de cache: { get(key) -> {at, data} | undefined, set(key, {at, data}) }, beide mogen async zijn.
 * Geeft { status, body } terug.
 */
export async function ophaaldata(searchParams, store) {
  const postcode = (searchParams.get("postcode") || "").replace(/\s+/g, "").toUpperCase();
  const huisnummer = (searchParams.get("huisnummer") || "").trim();
  const toevoeging = (searchParams.get("toevoeging") || "").replace(/[\s-]+/g, "").toUpperCase();

  if (!/^[1-9]\d{3}[A-Z]{2}$/.test(postcode) || !/^\d{1,5}$/.test(huisnummer) || !/^[A-Z0-9]{0,6}$/.test(toevoeging)) {
    return { status: 400, body: { error: "Ongeldige postcode, huisnummer of toevoeging." } };
  }

  const gemeente = (searchParams.get("gemeente") || "").trim().toLowerCase();
  const straat = (searchParams.get("straat") || "").replace(/\s+/g, " ").trim().slice(0, 255);
  const plaats = (searchParams.get("plaats") || "").replace(/\s+/g, " ").trim().slice(0, 50);
  // hasOwn: anders levert een gemeente als "constructor" een ingebouwde functie op in plaats van niets
  const orgId = Object.hasOwn(BURGERPORTAAL_ORGS, gemeente) ? BURGERPORTAAL_ORGS[gemeente] : null;
  const primary = orgId
    ? { name: "Burgerportaal", run: () => fetchBurgerportaal(orgId, postcode, huisnummer, toevoeging) }
    : REINIS_GEMEENTEN.has(gemeente)
      ? { name: "Reinis", run: () => fetchReinis(postcode, huisnummer, toevoeging) }
      : { name: "mijnafvalwijzer.nl", run: () => fetchPickups(postcode, huisnummer, toevoeging) };

  // De cachesleutel bevat alles wat het antwoord bepaalt. Anders kan een verzoek met een verkeerde gemeente, straat
  // of plaats de kalender van het echte adres overschrijven. JSON houdt de velden ondubbelzinnig uit elkaar.
  const key = JSON.stringify([postcode, huisnummer, toevoeging, primary.name, orgId, straat.toLowerCase(), plaats.toLowerCase()]);
  // In de logs komen straat en plaats niet te staan
  const logKey = `${postcode}|${huisnummer}|${toevoeging}|${primary.name}`;
  const cached = await store.get(key);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { status: 200, body: { ...cached.data, cached: true } };
  }

  try {
    let source = primary.name;
    let result = null;
    let primaryError = null;
    try {
      result = await primary.run();
    } catch (error) {
      primaryError = error;
      console.error(`[api] ${logKey}: ${error.message}`);
    }

    if (!result?.supported && BINABLE_ENABLED) {
      try {
        const fallback = await fetchBinable({ postcode, huisnummer, toevoeging, straat, plaats });
        if (fallback.supported) {
          const { provider, ...rest } = fallback;
          result = rest;
          source = provider ? `${provider} via binable.app` : "binable.app";
        }
      } catch (error) {
        console.error(`[api] ${logKey} (binable.app): ${error.message}`);
      }
    }
    if (!result) throw primaryError;

    const data = { source, postcode, huisnummer, toevoeging, ...result, fetchedAt: new Date().toISOString() };
    await store.set(key, { at: Date.now(), data });
    return { status: 200, body: data };
  } catch (error) {
    console.error(`[api] ${logKey}: ${error.message}`);
    if (cached) return { status: 200, body: { ...cached.data, cached: true, stale: true } };
    return { status: 502, body: { error: "De ophaalkalender is nu niet bereikbaar. Probeer het later opnieuw." } };
  }
}
