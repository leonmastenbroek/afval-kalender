"use strict";

const PDOK = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";
const PDOK_FIELDS = "postcode,huisnummer,huisletter,huisnummertoevoeging,straatnaam,woonplaatsnaam,gemeentenaam,weergavenaam";
const STORAGE_KEY = "kliko-address";
const PICKUP_CACHE_KEY = "kliko-pickups";
const CLIENT_CACHE_MS = 6 * 60 * 60 * 1000;
const REFRESH_MS = 60 * 60 * 1000;
const UPCOMING_WEEKS = 6;

const WASTE_TYPES = [
  { key: "gft", match: /gft|groente|fruit/, name: "GFT", long: "Groente-, fruit- en tuinafval", color: "#5f8f4e", tip: "Schillen, etensresten, bladeren en gras. Geen plastic zakjes; composteerbare mogen alleen als je gemeente dat toestaat." },
  { key: "pmd", match: /pmd|plastic|pbd|pd\b|drankkarton/, name: "PMD", long: "Plastic, metaal en drankkartons", color: "#e08a2e", tip: "Spoel verpakkingen niet om; leeg is genoeg. Druk flessen en pakken niet plat, dan sorteren machines ze beter." },
  { key: "papier", match: /papier|karton|opk/, name: "Papier", long: "Papier en karton", color: "#3f6fa8", tip: "Vouw dozen plat en houd het papier droog. Pizzadozen met vet horen bij het restafval." },
  { key: "restafval", match: /rest/, name: "Restafval", long: "Restafval", color: "#555b5e", tip: "Wat je niet kunt scheiden. Glas, textiel en klein chemisch afval breng je apart weg." },
  { key: "glas", match: /glas/, name: "Glas", long: "Glas", color: "#3f8f8a", tip: "Alleen potten en flessen. Drinkglazen en ovenschalen horen bij het restafval." },
  { key: "textiel", match: /textiel|kleding/, name: "Textiel", long: "Textiel en kleding", color: "#8b65a0", tip: "Schoon en droog, in een dichte zak. Schoenen per paar aan elkaar." },
  { key: "kerstbomen", match: /kerstbo/, name: "Kerstboom", long: "Kerstbomen", color: "#2f6b45", tree: true, tip: "Haal alle versiering, de piek en de pot eraf voordat je de boom aan de straat legt." },
  { key: "snoeiafval", match: /snoei|takken|tuinafval|grof tuin/, name: "Snoeiafval", long: "Snoei- en tuinafval", color: "#8a6d3b", tip: "Bundel takken in bossen van maximaal 1,5 meter lang." },
  { key: "grofvuil", match: /grof/, name: "Grofvuil", long: "Grofvuil", color: "#7d7466", tip: "Grofvuil wordt meestal alleen op afspraak opgehaald." },
  { key: "kca", match: /kca|chemisch|klein gevaarlijk/, name: "Chemisch", long: "Klein chemisch afval", color: "#b5524a", tip: "Lever chemisch afval nooit los af; geef het mee aan de chemokar of breng het naar de milieustraat." },
];

// Scheidingswijzer: de gemene deler van de landelijke wel/niet-lijsten (GFT: VANG-HHA, PMD: Verpact/VNG vanaf
// 1-1-2026) en Milieu Centraal. Waar gemeenten van elkaar verschillen staat dat in `varies`, niet in de lijsten.
const SORTING_GUIDE = {
  gft: {
    yes: ["Schillen en etensresten, ook vlees, vis en botjes", "Koffiedik, koffiefilters, koffiepads en theezakjes", "Eierschalen en notendoppen", "Bladeren, gras, bloemen en planten", "Keukenpapier met etensresten"],
    no: ["Plastic en composteerbare verpakkingen", "Koffiecups", "Kattenbakvulling en luiers", "Zand, stenen en grind"],
    varies: "Composteerbare gft-zakjes met het kiemplantlogo mogen niet in elke gemeente.",
  },
  pmd: {
    yes: ["Plastic flessen, bakjes, zakken en folie", "Blikjes, conserven, doppen en deksels", "Drinkpakken", "Lege spuitbussen uit het huishouden", "Koffiecups van plastic of aluminium"],
    no: ["Verpakkingen waar nog iets in zit", "Speelgoed en ander hard plastic", "Piepschuim", "Fruitnetjes", "Gasflesjes en medisch afval"],
    varies: "In sommige gemeenten mag pmd bij het restafval; het wordt er dan later uitgehaald.",
  },
  papier: {
    yes: ["Kranten, folders en enveloppen", "Kartonnen dozen, plat gevouwen", "Wc-rolletjes", "Kassabonnen"],
    no: ["Tissues en keukenpapier", "Dozen met etensresten of veel vet", "Drinkpakken", "Behang", "Ordners met plastic of metaal"],
    varies: "Grote kartonnen dozen mogen niet overal mee.",
  },
  restafval: {
    yes: ["Kattenbakvulling en stofzuigerzakken", "Tissues en vieze pizzadozen", "Drinkglazen en ovenschalen", "Piepschuim"],
    no: ["Batterijen, verf en ander chemisch afval", "Elektrische apparaten", "Glazen potten en flessen", "Kleding en schoenen", "Gft en papier"],
    varies: "Luiers horen hier, tenzij je gemeente ze apart inzamelt. Pmd mag er alleen bij als je gemeente dat zegt.",
  },
  glas: {
    yes: ["Glazen flessen", "Glazen potten, een restje is niet erg"],
    no: ["Drinkglazen en vazen", "Ovenschalen en kristal", "Spiegels en ruiten"],
    varies: "Een dop of deksel mag er meestal op blijven.",
  },
  textiel: {
    yes: ["Kleding, ook kapot of versleten", "Schoenen, per paar aan elkaar", "Dekens en kussenslopen"],
    no: ["Nat textiel", "Textiel met olie of verf"],
    varies: "Dekbedden en kussens mogen niet overal mee.",
  },
  kca: {
    yes: ["Batterijen", "Verf en verdunner", "Spaarlampen en tl-buizen", "Vloeibare gootsteenontstopper"],
    no: ["Injectienaalden (die gaan in een naaldenbox)"],
    varies: "Medicijnen kun je meestal bij de apotheek inleveren. Lege, droge verfblikken mogen vaak bij het restafval.",
  },
};

const els = {
  headerLocation: document.getElementById("header-location"),
  locateButton: document.getElementById("locate-button"),
  locateInline: document.getElementById("locate-inline"),
  weekLabel: document.getElementById("week-label"),
  rangeLabel: document.getElementById("range-label"),
  form: document.getElementById("address-form"),
  input: document.getElementById("address-input"),
  clearAddress: document.getElementById("clear-address"),
  suggestions: document.getElementById("suggestions"),
  hint: document.getElementById("address-hint"),
  notice: document.getElementById("notice"),
  curb: document.getElementById("curb"),
  caption: document.getElementById("scene-caption"),
  weekEyebrow: document.getElementById("week-eyebrow"),
  heroTitle: document.getElementById("hero-title"),
  weekDays: document.getElementById("week-days"),
  addressLine: document.getElementById("address-line"),
  apiState: document.getElementById("api-state"),
  binList: document.getElementById("bin-list"),
  nextTitle: document.getElementById("next-title"),
  nextCopy: document.getElementById("next-copy"),
  nextTip: document.getElementById("next-tip"),
  upcoming: document.getElementById("upcoming"),
  sourceNote: document.getElementById("source-note"),
  weekToggle: document.querySelectorAll(".week-toggle button"),
};

const state = {
  address: null,
  pickups: [],
  weekOffset: 0,
  suggestionItems: [],
  activeSuggestion: -1,
  suggestTimer: 0,
  suggestController: null,
  requestId: 0,
};

/* ---------- Datumhulpjes (lokale kalenderdagen, geen tijdzones) ---------- */

const fmtDay = new Intl.DateTimeFormat("nl-NL", { weekday: "long" });
const fmtShortDay = new Intl.DateTimeFormat("nl-NL", { weekday: "short" });
const fmtDayMonth = new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short" });
const fmtLong = new Intl.DateTimeFormat("nl-NL", { weekday: "long", day: "numeric", month: "long" });

function parseDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toIso(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function addDays(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function today() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function startOfWeek(date) {
  return addDays(date, -((date.getDay() + 6) % 7));
}

function isoWeek(date) {
  const thursday = addDays(date, 3 - ((date.getDay() + 6) % 7));
  const firstThursday = new Date(thursday.getFullYear(), 0, 4);
  return 1 + Math.round(((thursday - firstThursday) / 86400000 - 3 + ((firstThursday.getDay() + 6) % 7)) / 7);
}

function daysBetween(a, b) {
  return Math.round((b - a) / 86400000);
}

function relativeDay(date) {
  const diff = daysBetween(today(), date);
  if (diff === 0) return "vandaag";
  if (diff === 1) return "morgen";
  if (diff === 2) return "overmorgen";
  if (diff < 0) return diff === -1 ? "gisteren" : `${-diff} dagen geleden`;
  if (diff < 7) return fmtDay.format(date);
  return `over ${diff} dagen`;
}

function formatRange(start) {
  const end = addDays(start, 6);
  return `${fmtDayMonth.format(start)} – ${fmtDayMonth.format(end)}`.replace(/\./g, "");
}

function capitalize(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ---------- Afvaltypes en illustraties ---------- */

function wasteInfo(pickup) {
  const parts = pickup.type.toLowerCase().split("-").filter(Boolean);
  if (parts.length > 1) {
    const found = parts.map((part) => WASTE_TYPES.find((type) => type.match.test(part)));
    if (found.every(Boolean)) {
      return {
        key: found.map((f) => f.key).join("+"),
        name: found.map((f) => f.name).join(" + "),
        long: `Duobak: ${found.map((f) => f.long.toLowerCase()).join(" en ")}`,
        color: found[0].color,
        color2: found[1].color,
        tip: `Duobak: houd beide vakken gescheiden. ${found[0].tip}`,
      };
    }
  }
  const haystack = `${pickup.type} ${pickup.label}`.toLowerCase();
  const found = WASTE_TYPES.find((type) => type.match.test(haystack));
  return found || { key: pickup.type, name: pickup.label, long: pickup.label, color: "#8c928a", tip: "Kijk op de site van je gemeente wat hierbij hoort." };
}

// Een duobak (sleutel "papier+pmd") krijgt de lijsten van beide vakken; onbekende soorten krijgen niets.
function sortingGuide(info) {
  const keys = info.key.split("+").filter((key) => Object.hasOwn(SORTING_GUIDE, key));
  if (!keys.length) return "";
  const list = (title, className, items) => `<div class="${className}"><p>${title}</p><ul>${items.map((item) => `<li>${item}</li>`).join("")}</ul></div>`;
  const parts = keys.map((key) => {
    const { yes, no, varies } = SORTING_GUIDE[key];
    const heading = keys.length > 1 ? `<h3>${WASTE_TYPES.find((type) => type.key === key).long}</h3>` : "";
    return `${heading}<div class="guide-lists">${list("Wel", "guide-yes", yes)}${list("Niet", "guide-no", no)}</div>
      <p class="guide-varies"><strong>Verschilt per gemeente:</strong> ${varies}</p>`;
  });
  return `<details class="guide" data-key="${escapeHtml(info.key)}"><summary>Wat hoort erin?<span class="visually-hidden"> (${escapeHtml(info.name)})</span></summary>${parts.join("")}</details>`;
}

function shade(hex, amount) {
  const value = parseInt(hex.slice(1), 16);
  const channel = (shift) => Math.max(0, Math.min(255, ((value >> shift) & 255) + amount));
  return `#${[16, 8, 0].map((shift) => channel(shift).toString(16).padStart(2, "0")).join("")}`;
}

function binSvg(info, { open = false } = {}) {
  if (info.tree) {
    return `<svg viewBox="0 0 60 80" aria-hidden="true"><path d="M30 6 12 34h9L8 54h15L12 68h36L37 54h15L39 34h9Z" fill="${info.color}"/><path d="M30 6 12 34h9L8 54h15L12 68h18Z" fill="${shade(info.color, 18)}"/><rect x="26" y="66" width="8" height="10" rx="1.5" fill="#7a5a43"/></svg>`;
  }
  const body = info.color;
  const dark = shade(info.color, -34);
  const light = shade(info.color, 22);
  const lid = open
    ? `<g class="bin-lid is-open"><path d="M9 17 49 9" stroke="${dark}" stroke-width="6" stroke-linecap="round"/><path d="M46 8h6" stroke="${dark}" stroke-width="4" stroke-linecap="round"/></g>`
    : `<g class="bin-lid"><rect x="7" y="13" width="46" height="7" rx="3" fill="${dark}"/><rect x="46" y="9" width="8" height="5" rx="2" fill="${dark}"/></g>`;
  return `<svg viewBox="0 0 60 80" aria-hidden="true">
    <path d="M10 20h40l-4 50a4 4 0 0 1-4 3.6H18a4 4 0 0 1-4-3.6Z" fill="${body}"/>
    ${info.color2 ? `<path d="M30 20h20l-4 50a4 4 0 0 1-4 3.6H30Z" fill="${info.color2}"/><path d="M30 20v53.6" stroke="${dark}" stroke-width="1.4" opacity=".5"/>` : ""}
    <path d="M10 20h13l-2 53.6h-3a4 4 0 0 1-4-3.6Z" fill="${light}" opacity=".55"/>
    <path d="M17 30h26M18 40h24" stroke="${dark}" stroke-width="1.6" stroke-linecap="round" opacity=".35"/>
    ${lid}
    <circle cx="19" cy="74" r="5" fill="#2c3331"/><circle cx="19" cy="74" r="2" fill="#7d8581"/>
    <circle cx="41" cy="74" r="5" fill="#2c3331"/><circle cx="41" cy="74" r="2" fill="#7d8581"/>
  </svg>`;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

/* ---------- Meldingen en status ---------- */

function showNotice(message) {
  els.notice.textContent = message;
  els.notice.hidden = !message;
}

function setApiState(text, kind = "ok") {
  els.apiState.className = `api-state ${kind === "ok" ? "" : kind}`;
  els.apiState.innerHTML = `<span class="api-dot"></span><span>${escapeHtml(text)}</span>`;
}

/* ---------- PDOK: adres zoeken, opzoeken en omgekeerd geocoderen ---------- */

async function pdok(path, params, signal) {
  const url = `${PDOK}/${path}?${new URLSearchParams(params)}`;
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`PDOK ${response.status}`);
  return (await response.json()).response?.docs || [];
}

function addressFromDoc(doc) {
  if (!doc?.postcode || !doc?.huisnummer) return null;
  return {
    postcode: doc.postcode,
    huisnummer: String(doc.huisnummer),
    toevoeging: `${doc.huisletter || ""}${doc.huisnummertoevoeging || ""}`,
    straat: doc.straatnaam || "",
    plaats: doc.woonplaatsnaam || "",
    gemeente: doc.gemeentenaam || "",
    label: doc.weergavenaam || `${doc.straatnaam} ${doc.huisnummer}, ${doc.woonplaatsnaam}`,
  };
}

async function lookupById(id) {
  const [doc] = await pdok("lookup", { id, fl: PDOK_FIELDS });
  return addressFromDoc(doc);
}

async function searchAddress(text) {
  const cleaned = text.trim();
  const pc = cleaned.replace(/\s+/g, " ").match(/^([1-9]\d{3})\s?([a-z]{2})[\s,-]+(\d{1,5})\s*[-\s]?([a-z0-9]{0,6})$/i);
  const query = pc ? `postcode:${pc[1]}${pc[2].toUpperCase()} AND huisnummer:${pc[3]}` : cleaned;
  const docs = await pdok("free", { q: query, fq: "type:adres", rows: pc ? 20 : 1, fl: PDOK_FIELDS });
  if (pc && pc[4]) {
    const wanted = pc[4].toUpperCase();
    const exact = docs.find((doc) => `${doc.huisletter || ""}${doc.huisnummertoevoeging || ""}`.toUpperCase() === wanted);
    if (exact) return addressFromDoc(exact);
  }
  if (pc) {
    const plain = docs.find((doc) => !doc.huisletter && !doc.huisnummertoevoeging) || docs[0];
    return addressFromDoc(plain);
  }
  return addressFromDoc(docs[0]);
}

async function reverseGeocode(lat, lon) {
  const [doc] = await pdok("reverse", { lat, lon, type: "adres", rows: 1, fl: PDOK_FIELDS });
  return addressFromDoc(doc);
}

/* ---------- Suggesties tijdens het typen ---------- */

function closeSuggestions() {
  els.suggestions.hidden = true;
  els.suggestions.innerHTML = "";
  els.input.setAttribute("aria-expanded", "false");
  state.suggestionItems = [];
  state.activeSuggestion = -1;
}

function renderSuggestions() {
  if (!state.suggestionItems.length) return closeSuggestions();
  els.suggestions.innerHTML = state.suggestionItems
    .map((item, index) => `<li role="option" id="sugg-${index}" data-index="${index}" class="${index === state.activeSuggestion ? "is-active" : ""}" aria-selected="${index === state.activeSuggestion}">${escapeHtml(item.weergavenaam)}</li>`)
    .join("");
  els.suggestions.hidden = false;
  els.input.setAttribute("aria-expanded", "true");
  if (state.activeSuggestion >= 0) els.input.setAttribute("aria-activedescendant", `sugg-${state.activeSuggestion}`);
  else els.input.removeAttribute("aria-activedescendant");
}

function queueSuggestions() {
  clearTimeout(state.suggestTimer);
  const text = els.input.value.trim();
  if (text.length < 3) return closeSuggestions();
  state.suggestTimer = setTimeout(async () => {
    state.suggestController?.abort();
    state.suggestController = new AbortController();
    try {
      const docs = await pdok("suggest", { q: text, fq: "type:adres", rows: 6 }, state.suggestController.signal);
      if (els.input.value.trim() !== text) return;
      state.suggestionItems = docs;
      state.activeSuggestion = -1;
      renderSuggestions();
    } catch (error) {
      if (error.name !== "AbortError") closeSuggestions();
    }
  }, 180);
}

async function chooseSuggestion(index) {
  const item = state.suggestionItems[index];
  if (!item) return;
  els.input.value = item.weergavenaam;
  closeSuggestions();
  try {
    const address = await lookupById(item.id);
    if (!address) throw new Error("onvolledig adres");
    await selectAddress(address);
  } catch {
    showNotice("Dit adres kon niet worden opgezocht. Probeer postcode en huisnummer.");
  }
}

/* ---------- Locatie ---------- */

function locate({ silent = false } = {}) {
  if (!("geolocation" in navigator)) {
    if (!silent) showNotice("Je browser ondersteunt geen locatiebepaling. Vul je adres in.");
    return;
  }
  els.headerLocation.textContent = "Locatie bepalen…";
  setApiState("Locatie bepalen", "loading");
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      try {
        const address = await reverseGeocode(coords.latitude.toFixed(6), coords.longitude.toFixed(6));
        if (!address) throw new Error("geen adres");
        els.input.value = address.label;
        if (coords.accuracy > 60) showNotice(`Je locatie is tot op ${Math.round(coords.accuracy)} m nauwkeurig. Klopt ${address.label} niet? Vul je adres dan zelf in.`);
        await selectAddress(address, { keepNotice: coords.accuracy > 60 });
      } catch {
        resetHeader();
        showNotice("Bij je locatie is geen Nederlands adres gevonden. Vul je adres zelf in.");
      }
    },
    (error) => {
      resetHeader();
      if (silent) return;
      const reason = error.code === error.PERMISSION_DENIED
        ? "Je hebt geen toestemming gegeven voor je locatie."
        : "Je locatie kon niet worden bepaald.";
      const secure = window.isSecureContext ? "" : " Locatie werkt alleen via HTTPS.";
      showNotice(`${reason}${secure} Vul je adres in.`);
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 5 * 60 * 1000 },
  );
}

function resetHeader() {
  els.headerLocation.textContent = state.address ? `${state.address.straat} ${state.address.huisnummer}${state.address.toevoeging}` : "Geen adres";
  if (!state.address) setApiState("Wacht op adres", "idle");
}

/* ---------- Ophaaldata ---------- */

async function selectAddress(address, { keepNotice = false } = {}) {
  state.address = address;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(address));
  if (!keepNotice) showNotice("");
  resetHeader();
  els.addressLine.textContent = `${address.label}${address.gemeente ? ` · gemeente ${address.gemeente}` : ""}`;
  await loadPickups();
}

function addressKey(address) {
  return `${address.postcode}|${address.huisnummer}|${address.toevoeging}`;
}

function readPickupCache(address) {
  try {
    const cached = JSON.parse(localStorage.getItem(PICKUP_CACHE_KEY) || "null");
    return cached?.key === addressKey(address) && Array.isArray(cached.data?.pickups) ? cached : null;
  } catch {
    return null;
  }
}

function writePickupCache(address, data) {
  try {
    localStorage.setItem(PICKUP_CACHE_KEY, JSON.stringify({ key: addressKey(address), at: Date.now(), data }));
  } catch {
    // Opslag vol of uitgeschakeld: dan maar zonder cache.
  }
}

async function loadPickups({ force = false } = {}) {
  const address = state.address;
  if (!address) return;
  const requestId = ++state.requestId;
  const cached = readPickupCache(address);

  // Eerst direct tonen wat we al hebben; vers genoeg → geen netwerkverzoek.
  if (cached) {
    applyPickupData(address, cached.data, { fromCache: true });
    if (!force && Date.now() - cached.at < CLIENT_CACHE_MS) return;
  }

  setApiState("Ophaaldagen laden", "loading");
  if (!cached) document.body.classList.add("is-loading");
  try {
    const params = new URLSearchParams({ postcode: address.postcode, huisnummer: address.huisnummer, toevoeging: address.toevoeging, gemeente: address.gemeente || "", straat: address.straat || "", plaats: address.plaats || "" });
    const response = await fetch(`api/ophaaldata?${params}`);
    const data = await response.json().catch(() => ({}));
    if (requestId !== state.requestId) return;
    if (!response.ok) throw new Error(data.error || "De ophaalkalender is niet bereikbaar.");
    if (data.supported) writePickupCache(address, data);
    applyPickupData(address, data);
  } catch (error) {
    if (requestId !== state.requestId) return;
    if (cached) {
      setApiState("Opgeslagen gegevens", "error");
    } else {
      setApiState("Niet geladen", "error");
      showNotice(error.message);
    }
  } finally {
    if (requestId === state.requestId) document.body.classList.remove("is-loading");
  }
}

function applyPickupData(address, data, { fromCache = false } = {}) {
  if (!data.supported) {
    state.pickups = [];
    render();
    setApiState("Geen kalender gevonden", "error");
    showNotice(`Voor dit adres is geen ophaalkalender gevonden${address.gemeente ? ` (gemeente ${address.gemeente} wordt nog niet ondersteund of het adres is onbekend)` : ""}. Kijk daarvoor op de website van je gemeente.`);
    return;
  }

  state.pickups = data.pickups.map((pickup) => ({ ...pickup, day: parseDate(pickup.date), info: wasteInfo(pickup) }));
  els.sourceNote.textContent = `Bron: ${data.source}${data.stale || fromCache ? " (opgeslagen)" : ""}`;
  setApiState(fromCache ? "Uit geheugen" : data.stale ? "Opgeslagen gegevens" : "Ophaaldagen actueel", data.stale ? "error" : "ok");
  render();
}

/* ---------- Weergave ---------- */

function pickupsBetween(start, endExclusive) {
  return state.pickups.filter((p) => p.day >= start && p.day < endExclusive);
}

function uniqueByType(pickups) {
  const seen = new Map();
  for (const pickup of pickups) if (!seen.has(pickup.info.key)) seen.set(pickup.info.key, pickup);
  return [...seen.values()];
}

function joinNames(names) {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} en ${names.at(-1)}`;
}

function renderIntro() {
  const start = startOfWeek(today());
  els.weekLabel.textContent = `WEEK ${isoWeek(today())}`;
  els.rangeLabel.textContent = formatRange(start).toUpperCase();
}

function renderWeek() {
  const now = today();
  const start = addDays(startOfWeek(now), state.weekOffset * 7);
  const end = addDays(start, 7);
  const weekPickups = pickupsBetween(start, end);
  const types = uniqueByType(weekPickups);
  const isThisWeek = state.weekOffset === 0;

  els.weekEyebrow.textContent = `${isThisWeek ? "DEZE WEEK" : "VOLGENDE WEEK"} · WEEK ${isoWeek(start)} · ${formatRange(start).toUpperCase()}`;

  if (!state.address) {
    els.heroTitle.textContent = "Nog geen adres gekozen";
  } else if (!state.pickups.length) {
    els.heroTitle.textContent = "Geen ophaaldagen bekend";
  } else if (!types.length) {
    els.heroTitle.textContent = isThisWeek ? "Deze week wordt er niets opgehaald" : "Volgende week wordt er niets opgehaald";
  } else {
    els.heroTitle.textContent = `${isThisWeek ? "Deze week" : "Volgende week"}: ${joinNames(types.map((t) => t.info.name))}`;
  }

  // Kliko's aan de stoeprand (klikbaar: Arthur en Annabel halen ze om en om op)
  cancelPickup();
  if (types.length) {
    els.curb.innerHTML = types
      .map((pickup, index) => {
        const done = pickup.day < now && !weekPickups.some((p) => p.info.key === pickup.info.key && p.day >= now);
        return `<button type="button" class="curb-bin${done ? " is-done" : ""}" style="--i:${index}" data-name="${escapeHtml(pickup.info.name)}" aria-label="Laat Arthur of Annabel de ${escapeHtml(pickup.info.name)}-kliko ophalen">
          ${binSvg(pickup.info, { open: done })}
          <span class="curb-label">${escapeHtml(pickup.info.name)}</span>
        </button>`;
      })
      .join("");
    const upcoming = weekPickups.find((p) => p.day >= now);
    els.caption.textContent = upcoming
      ? `${relativeDay(upcoming.day).toUpperCase()}: ${upcoming.info.name.toUpperCase()}`
      : "ALLES IS AL OPGEHAALD DEZE WEEK";
  } else {
    els.curb.innerHTML = "";
    els.caption.textContent = state.address ? "DE STOEP BLIJFT LEEG" : "ZOEK EEN ADRES OM TE BEGINNEN";
  }

  // Zeven dagen
  els.weekDays.innerHTML = Array.from({ length: 7 }, (_, offset) => {
    const day = addDays(start, offset);
    const dayPickups = weekPickups.filter((p) => p.day.getTime() === day.getTime());
    const classes = ["week-day"];
    if (day.getTime() === now.getTime()) classes.push("is-today");
    if (day < now) classes.push("is-past");
    if (dayPickups.length) classes.push("has-pickup");
    const chips = dayPickups
      .map((p) => `<span class="day-bin" style="--bin:${p.info.color}" title="${escapeHtml(p.label)}">${binSvg(p.info)}<span>${escapeHtml(p.info.name)}</span></span>`)
      .join("");
    return `<div class="${classes.join(" ")}" style="--day-index:${offset}">
      <span class="week-day-name">${escapeHtml(fmtShortDay.format(day).replace(".", ""))}</span>
      <span class="week-day-date">${day.getDate()}</span>
      <div class="week-day-bins">${chips || '<span class="day-empty">—</span>'}</div>
      ${day.getTime() === now.getTime() ? '<span class="today-tag">vandaag</span>' : ""}
    </div>`;
  }).join("");
}

function renderBins() {
  const now = today();
  const future = state.pickups.filter((p) => p.day >= now);
  const types = uniqueByType(future);
  if (!types.length) {
    els.binList.innerHTML = `<p class="empty-copy">${state.address ? "Geen komende ophaaldagen gevonden." : "Nog geen gegevens."}</p>`;
    return;
  }
  // Opengeklapte wijzers blijven open als de gegevens worden ververst
  const openGuides = new Set([...els.binList.querySelectorAll(".guide[open]")].map((guide) => guide.dataset.key));
  els.binList.innerHTML = types
    .map((next) => {
      const sameType = state.pickups.filter((p) => p.info.key === next.info.key);
      const gaps = sameType.slice(1).map((p, i) => daysBetween(sameType[i].day, p.day)).filter((g) => g > 0);
      const median = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0;
      const rhythm = median === 7 ? "elke week" : median > 0 && median % 7 === 0 && median <= 56 ? `elke ${median / 7} weken` : median >= 25 && median <= 35 ? "elke maand" : "";
      const diff = daysBetween(now, next.day);
      const progress = median ? Math.max(4, Math.min(100, 100 - (diff / median) * 100)) : 50;
      return `<div class="bin-row" style="--bin:${next.info.color}">
        <span class="bin-icon">${binSvg(next.info)}</span>
        <div class="bin-text">
          <p class="bin-name">${escapeHtml(next.info.name)}${next.label.toLowerCase() !== next.info.name.toLowerCase() ? `<span>${escapeHtml(next.label)}</span>` : ""}</p>
          ${rhythm ? `<div class="bin-bar"><span style="width:${progress}%"></span></div>` : ""}
        </div>
        <div class="bin-when">
          <p class="bin-relative">${escapeHtml(capitalize(relativeDay(next.day)))}</p>
          <p class="bin-date">${escapeHtml(fmtLong.format(next.day))}${rhythm ? ` · ${rhythm}` : ""}</p>
        </div>
        ${sortingGuide(next.info)}
      </div>`;
    })
    .join("");
  els.binList.querySelectorAll(".guide").forEach((guide) => { guide.open = openGuides.has(guide.dataset.key); });
}

function renderNext() {
  const now = today();
  const next = state.pickups.find((p) => p.day >= now);
  if (!next) {
    els.nextTitle.textContent = "—";
    els.nextCopy.textContent = state.address ? "Er zijn geen komende ophaaldagen bekend voor dit adres." : "Kies een adres en we vertellen je wat je straks aan de straat zet.";
    return;
  }
  const sameDay = state.pickups.filter((p) => p.date === next.date);
  const names = joinNames(uniqueByType(sameDay).map((p) => p.info.name));
  const diff = daysBetween(now, next.day);
  els.nextTitle.textContent = `${capitalize(relativeDay(next.day))}: ${names}`;
  els.nextCopy.textContent = diff === 0
    ? `Vandaag wordt ${names} opgehaald. Staat de kliko al buiten?`
    : diff === 1
      ? `Zet vanavond ${names} aan de straat, dan ben je morgenvroeg op tijd.`
      : `Op ${fmtLong.format(next.day)} wordt ${names} opgehaald.`;
  els.nextTip.textContent = next.info.tip;
}

function renderUpcoming() {
  if (!state.pickups.length) {
    els.upcoming.innerHTML = `<p class="empty-copy">${state.address ? "Geen gegevens voor dit adres." : "Nog geen gegevens."}</p>`;
    return;
  }
  const firstWeek = addDays(startOfWeek(today()), 14);
  els.upcoming.innerHTML = Array.from({ length: UPCOMING_WEEKS }, (_, index) => {
    const start = addDays(firstWeek, index * 7);
    const pickups = pickupsBetween(start, addDays(start, 7));
    const items = pickups
      .map((p) => `<li style="--bin:${p.info.color}"><span class="mini-bin">${binSvg(p.info)}</span><span class="upcoming-name">${escapeHtml(p.info.name)}</span><span class="upcoming-day">${escapeHtml(fmtShortDay.format(p.day).replace(".", ""))} ${p.day.getDate()}</span></li>`)
      .join("");
    return `<article class="upcoming-week" style="--day-index:${index}">
      <p class="upcoming-week-label">Week ${isoWeek(start)}</p>
      <p class="upcoming-range">${escapeHtml(formatRange(start))}</p>
      <ul>${items || '<li class="upcoming-none">Geen ophaling</li>'}</ul>
    </article>`;
  }).join("");
}

/* ---------- Arthur en Annabel: halen om en om een aangeklikte kliko op ---------- */

const COLLECTORS = [
  { id: "arthur", name: "Arthur", src: "aj-afvalman.svg" },
  { id: "annabel", name: "Annabel", src: "dochter-personage.svg" },
];
const COLLECTOR_KEY = "kliko-collector";
const pickupState = { busy: false, animations: [], timers: [], bin: null };
const collectorMarkup = {};
let collectorTurn = readCollectorTurn();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function readCollectorTurn() {
  try {
    return localStorage.getItem(COLLECTOR_KEY) === "annabel" ? 1 : 0;
  } catch {
    return 0;
  }
}

// Geeft wie er aan de beurt is en onthoudt de volgende, ook voor een later bezoek.
function takeTurn() {
  const collector = COLLECTORS[collectorTurn];
  collectorTurn = (collectorTurn + 1) % COLLECTORS.length;
  try {
    localStorage.setItem(COLLECTOR_KEY, COLLECTORS[collectorTurn].id);
  } catch {
    // Geen opslag beschikbaar: dan alleen om en om binnen dit bezoek.
  }
  return collector;
}

async function collectorLayer({ id, src }) {
  let layer = document.getElementById(id);
  if (layer) return layer;
  collectorMarkup[id] ??= fetch(src).then((r) => (r.ok ? r.text() : Promise.reject(new Error("svg"))));
  const markup = await collectorMarkup[id];
  layer = document.getElementById(id);
  if (layer) return layer;
  layer = document.createElement("div");
  layer.id = id;
  layer.className = "collector";
  layer.setAttribute("aria-hidden", "true");
  layer.innerHTML = markup;
  // Draaipunten staan per personage in de SVG (viewBox-pixels)
  layer.querySelectorAll("[data-pivot]").forEach((part) => {
    const [x, y] = part.dataset.pivot.split(" ");
    part.style.transformOrigin = `${x}px ${y}px`;
  });
  els.curb.parentElement.append(layer);
  return layer;
}

const wait = (ms) => new Promise((resolve) => pickupState.timers.push(setTimeout(resolve, ms)));

function play(el, keyframes, options) {
  const animation = el.animate(keyframes, { fill: "forwards", ...options });
  pickupState.animations.push(animation);
  return animation.finished;
}

function cancelPickup() {
  pickupState.animations.forEach((a) => a.cancel());
  pickupState.timers.forEach(clearTimeout);
  pickupState.animations = [];
  pickupState.timers = [];
  document.querySelectorAll(".collector").forEach((layer) => { layer.className = "collector"; });
  if (pickupState.bin) pickupState.bin.classList.remove("is-away", "is-taken");
  pickupState.bin = null;
  pickupState.busy = false;
}

async function pickupBin(bin) {
  if (pickupState.busy) return;
  pickupState.busy = true;
  pickupState.bin = bin;
  const previousCaption = els.caption.textContent;
  const collector = takeTurn();
  els.caption.textContent = `${collector.name.toUpperCase()} HAALT DE ${bin.dataset.name.toUpperCase()} OP!`;

  try {
    if (reducedMotion.matches) {
      bin.classList.add("is-away");
      await wait(3000);
      return;
    }

    const layer = await collectorLayer(collector);
    if (pickupState.bin !== bin) return;
    const art = layer.parentElement.getBoundingClientRect();
    const binBox = bin.querySelector("svg").getBoundingClientRect();
    const binLeft = binBox.left - art.left;

    // Het kind is een stuk groter dan de kliko; de rechterhand (≈ 95% van de breedte) pakt de linkerrand.
    const height = binBox.height * 1.75;
    const width = height * (320 / 420);
    layer.style.height = `${height}px`;
    layer.style.width = `${width}px`;
    layer.style.bottom = `${art.bottom - binBox.bottom - height * 0.035}px`;
    const target = binLeft + binBox.width * 0.14 - width * 0.95;
    const start = -width - 10;
    const speed = Math.max(art.width, 600) / 3200; // px per ms
    const walkIn = Math.min(2600, Math.max(900, (target - start) / speed));

    bin.style.animation = "none";
    layer.className = "collector is-visible is-walking";
    await play(layer, [{ transform: `translateX(${start}px)` }, { transform: `translateX(${target}px)` }], { duration: walkIn, easing: "linear" });

    // Stilstaan, kliko pakken en kantelen
    layer.className = "collector is-visible is-pulling";
    bin.classList.add("is-taken");
    await wait(350);
    await play(bin, [{ transform: "none" }, { transform: "rotate(-13deg)" }], { duration: 300, easing: "ease-out" });
    await wait(150);

    // Samen het beeld uit
    layer.className = "collector is-visible is-walking is-pulling";
    const distance = art.width - target + 20;
    const walkOut = Math.min(4000, Math.max(1100, distance / speed));
    await Promise.all([
      play(layer, [{ transform: `translateX(${target}px)` }, { transform: `translateX(${target + distance}px)` }], { duration: walkOut, easing: "ease-in" }),
      play(bin, [{ transform: "rotate(-13deg)" }, { transform: `translateX(${distance}px) rotate(-13deg)` }], { duration: walkOut, easing: "ease-in" }),
    ]);
    layer.className = "collector";
    els.caption.textContent = "OPGEHAALD! DE KLIKO KOMT ZO TERUG";
    await wait(2600);

    // Lege kliko rolt van links weer terug
    await play(bin, [
      { transform: `translateX(${-(binLeft + binBox.width + 30)}px) rotate(-8deg)`, offset: 0 },
      { transform: "translateX(6px) rotate(2deg)", offset: 0.75 },
      { transform: "none", offset: 1 },
    ], { duration: 1100, easing: "cubic-bezier(.25,.8,.35,1)" });
  } catch {
    // SVG niet geladen of animatie afgebroken: niets aan de hand.
  } finally {
    if (pickupState.bin === bin) {
      bin.classList.remove("is-away", "is-taken");
      pickupState.animations.forEach((a) => a.cancel());
      pickupState.animations = [];
      pickupState.timers = [];
      pickupState.bin = null;
      pickupState.busy = false;
      els.caption.textContent = previousCaption;
    }
  }
}

els.curb.addEventListener("click", (event) => {
  const bin = event.target.closest(".curb-bin");
  if (bin) pickupBin(bin);
});

function render() {
  renderIntro();
  renderWeek();
  renderBins();
  renderNext();
  renderUpcoming();
}

/* ---------- Gebeurtenissen ---------- */

els.input.addEventListener("input", queueSuggestions);
els.input.addEventListener("keydown", (event) => {
  const count = state.suggestionItems.length;
  if (event.key === "ArrowDown" && count) {
    event.preventDefault();
    state.activeSuggestion = (state.activeSuggestion + 1) % count;
    renderSuggestions();
  } else if (event.key === "ArrowUp" && count) {
    event.preventDefault();
    state.activeSuggestion = (state.activeSuggestion - 1 + count) % count;
    renderSuggestions();
  } else if (event.key === "Escape") {
    closeSuggestions();
  } else if (event.key === "Enter" && state.activeSuggestion >= 0) {
    event.preventDefault();
    chooseSuggestion(state.activeSuggestion);
  }
});
els.input.addEventListener("blur", () => setTimeout(closeSuggestions, 150));
// Alleen het veld leegmaken; het gekozen adres en de ophaaldagen blijven staan
els.clearAddress.addEventListener("click", () => {
  els.input.value = "";
  queueSuggestions();
  els.input.focus();
});
els.suggestions.addEventListener("mousedown", (event) => {
  const item = event.target.closest("li[data-index]");
  if (!item) return;
  event.preventDefault();
  chooseSuggestion(Number(item.dataset.index));
});

els.form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = els.input.value.trim();
  if (!text) return els.input.focus();
  closeSuggestions();
  setApiState("Adres zoeken", "loading");
  try {
    const address = await searchAddress(text);
    if (!address) {
      resetHeader();
      showNotice("Dit adres is niet gevonden. Probeer ‘straat huisnummer, plaats’ of ‘postcode huisnummer’.");
      return;
    }
    els.input.value = address.label;
    await selectAddress(address);
  } catch {
    resetHeader();
    showNotice("Het adres kon niet worden opgezocht. Controleer je internetverbinding.");
  }
});

els.hint.addEventListener("click", (event) => {
  const button = event.target.closest("[data-example]");
  if (!button) return;
  els.input.value = button.dataset.example;
  els.form.requestSubmit();
});

els.locateButton.addEventListener("click", () => locate());
els.locateInline.addEventListener("click", () => locate());

els.weekToggle.forEach((button) => {
  button.addEventListener("click", () => {
    state.weekOffset = Number(button.dataset.week);
    els.weekToggle.forEach((b) => {
      const active = b === button;
      b.classList.toggle("is-active", active);
      b.setAttribute("aria-selected", String(active));
    });
    renderWeek();
  });
});

// Scroll-reveal
const revealObserver = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          revealObserver.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12 })
  : null;
document.querySelectorAll(".reveal").forEach((el) => (revealObserver ? revealObserver.observe(el) : el.classList.add("is-visible")));

// Bij een nieuwe dag (of terugkeer naar het tabblad) opnieuw tekenen en verversen
let lastRenderedDay = toIso(today());
setInterval(() => {
  if (toIso(today()) !== lastRenderedDay) {
    lastRenderedDay = toIso(today());
    render();
  }
}, 60 * 1000);
setInterval(() => loadPickups(), REFRESH_MS);

/* ---------- Start ---------- */

render();
try {
  const linked = new URLSearchParams(location.search).get("adres");
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
  if (linked) {
    els.input.value = linked;
    els.form.requestSubmit();
  } else if (saved?.postcode && saved?.huisnummer) {
    els.input.value = saved.label || "";
    selectAddress(saved);
  } else {
    setApiState("Wacht op adres", "idle");
    locate({ silent: true });
  }
} catch {
  locate({ silent: true });
}
