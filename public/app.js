"use strict";

const PDOK = "https://api.pdok.nl/bzk/locatieserver/search/v3_1";
const PDOK_FIELDS = "postcode,huisnummer,huisletter,huisnummertoevoeging,straatnaam,woonplaatsnaam,gemeentenaam,weergavenaam";
const STORAGE_KEY = "kliko-address";
const PICKUP_CACHE_KEY = "kliko-pickups";
const CLIENT_CACHE_MS = 6 * 60 * 60 * 1000;
const REFRESH_MS = 60 * 60 * 1000;
const UPCOMING_WEEKS = 6;

const WASTE_TYPES = [
  { key: "gft", match: /gft|groente|fruit/, name: "GFT", long: "Groente-, fruit- en tuinafval", color: "#5f8f4e" },
  { key: "pmd", match: /pmd|plastic|pbd|pd\b|drankkarton/, name: "PMD", long: "Plastic, metaal en drankkartons", color: "#e08a2e" },
  { key: "papier", match: /papier|karton|opk/, name: "Papier", long: "Papier en karton", color: "#3f6fa8" },
  { key: "restafval", match: /rest/, name: "Restafval", long: "Restafval", color: "#555b5e" },
  { key: "glas", match: /glas/, name: "Glas", long: "Glas", color: "#3f8f8a" },
  { key: "textiel", match: /textiel|kleding/, name: "Textiel", long: "Textiel en kleding", color: "#8b65a0" },
  { key: "kerstbomen", match: /kerstbo/, name: "Kerstboom", long: "Kerstbomen", color: "#2f6b45", tree: true },
  { key: "snoeiafval", match: /snoei|takken|tuinafval|grof tuin/, name: "Snoeiafval", long: "Snoei- en tuinafval", color: "#8a6d3b" },
  { key: "grofvuil", match: /grof/, name: "Grofvuil", long: "Grofvuil", color: "#7d7466" },
  { key: "kca", match: /kca|chemisch|klein gevaarlijk/, name: "Chemisch", long: "Klein chemisch afval", color: "#b5524a" },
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

// Wisselende tips in het blok "Eerstvolgende", per soort (sleutel uit WASTE_TYPES). `months` beperkt een tip tot
// die maanden (1-12). Houd ze kort (max. ± 130 tekens) en in lijn met SORTING_GUIDE.
const TIPS = {
  gft: [
    { text: "Schillen, etensresten, bladeren en gras: het mag er allemaal in. Ook gekookte restjes, vlees, vis en botjes." },
    { text: "Leg een oude krant onder in de bak. Dan blijft er minder plakken en is hij makkelijker schoon te houden." },
    { text: "Laat de gft-bak elke ronde legen, ook als hij nog niet vol is. Dat scheelt stank." },
    { text: "Wissel natte etensresten af met een laagje bladeren of gras. Zo blijft de inhoud droger." },
    { text: "Theezakjes, koffiepads en koffiefilters mogen bij het gft. Koffiecups niet." },
    { text: "Geen plastic zakjes bij het gft. Composteerbare zakjes mogen alleen als je gemeente dat toestaat." },
    { text: "Maak de bak schoon met water en een borstel. Gebruik geen chloor: dat verstoort het composteren." },
    { text: "Zand, stenen en grind horen niet bij het gft. Klop de aarde van je onkruid voordat je het weggooit." },
    { text: "Warm weer? Zet de gft-bak in de schaduw en verpak vis- en vleesresten in een velletje krant tegen maden.", months: [5, 6, 7, 8, 9] },
    { text: "Veel blad in de tuin? Laat een deel onder de struiken liggen: egels en insecten overwinteren erin.", months: [10, 11] },
    { text: "Vorst op komst? Een krant onder in de bak helpt tegen vastvriezen. Gebruik geen zout of antivries.", months: [12, 1, 2] },
  ],
  pmd: [
    { text: "Spoel verpakkingen niet om; leeg is genoeg." },
    { text: "Druk flessen en pakken niet plat, dan sorteren machines ze beter." },
    { text: "Stop verpakkingen niet in elkaar. Losse verpakkingen zijn beter te sorteren." },
    { text: "Zit er statiegeld op je flesje of blikje? Lever het in, dan krijg je je geld terug." },
    { text: "Sinds 2026 mogen koffiecups van plastic en aluminium bij het pmd." },
    { text: "Lege spuitbussen uit het huishouden, zoals deodorant en slagroom, mogen sinds 2026 bij het pmd." },
    { text: "Speelgoed en ander hard plastic is geen verpakking en hoort dus niet bij het pmd." },
    { text: "Piepschuim lijkt een pmd-verpakking, maar hoort bij het restafval." },
    { text: "Trek het deksel helemaal los van het bakje. Verschillende materialen zijn dan beter te scheiden." },
    { text: "Composteerbaar plastic hoort niet bij het pmd: het is ander materiaal dan gewoon plastic." },
  ],
  papier: [
    { text: "Vouw dozen plat, dan past er veel meer in de bak." },
    { text: "Houd het papier droog en het deksel dicht. Nat papier is slechter te recyclen." },
    { text: "Pizzadozen met vet of etensresten horen bij het restafval." },
    { text: "Een nietje, een paperclip of het venster van een envelop is geen probleem: dat mag mee." },
    { text: "Twijfel je over glanzend papier? Doe de scheurtest: scheurt het niet, dan hoort het niet bij het papier." },
    { text: "Drinkpakken lijken van karton, maar horen niet bij het papier: er zit een laagje plastic in." },
    { text: "Tissues en keukenpapier horen niet bij het oud papier, ook niet als ze schoon zijn." },
    { text: "Eierdozen en wc-rolletjes mogen gewoon bij het oud papier." },
    { text: "Haal plastic folie om tijdschriften en piepschuim uit dozen voordat je ze weggooit." },
    { text: "Cadeaupapier mag bij het papier, behalve met glitter of een metallic laagje. Dat hoort bij het restafval.", months: [11, 12, 1] },
  ],
  restafval: [
    { text: "Alleen wat je niet kunt scheiden hoort hier. Hoe beter je scheidt, hoe leger deze bak." },
    { text: "Batterijen horen nooit bij het restafval: ze kunnen brand veroorzaken. Lever ze in bij de supermarkt." },
    { text: "Kapotte apparaten horen hier niet, ook kleine niet. Lever ze in bij een winkel of de milieustraat." },
    { text: "Glazen potten en flessen gaan naar de glasbak. Drinkglazen en ovenschalen horen wél hier." },
    { text: "Kapotte kleding hoort in de textielbak. Alleen nat of vies textiel gaat bij het restafval." },
    { text: "Pak scherven goed in voordat je ze weggooit, dan snijdt niemand zich eraan." },
    { text: "Giet frituurvet niet door de gootsteen. Lever het in een dichte fles in bij een inzamelpunt." },
    { text: "Doe restafval in een dichte zak. Dat scheelt stank en zwerfvuil bij het legen." },
    { text: "Vuurwerkresten horen bij het restafval, niet bij het papier. Maak ze eerst goed nat.", months: [12, 1] },
  ],
  glas: [
    { text: "Alleen potten en flessen. Drinkglazen en ovenschalen horen bij het restafval." },
    { text: "Potten hoef je niet om te spoelen. Leeg is genoeg." },
    { text: "Glas is steeds opnieuw te recyclen, dus elke pot telt mee." },
    { text: "Spiegels en ruiten zijn ander glas. Breng ze naar de milieustraat." },
    { text: "Zit er statiegeld op de fles? Breng hem terug naar de winkel." },
  ],
  textiel: [
    { text: "Lever textiel schoon en droog in, in een dichte zak." },
    { text: "Bind schoenen per paar aan elkaar, dan raken ze elkaar niet kwijt." },
    { text: "Ook kapotte of versleten kleding mag mee: die kan nog worden gerecycled." },
    { text: "Nat textiel gaat schimmelen en bederft de rest van de zak. Laat het eerst drogen." },
    { text: "Nog goed genoeg om te dragen? Ruil het, geef het weg of breng het naar de kringloop." },
  ],
  kerstbomen: [
    { text: "Haal alle versiering, de piek en de pot eraf voordat je de boom aan de straat legt." },
    { text: "Vergeet de lampjes niet. Kapotte kerstverlichting is elektrisch afval en hoort niet bij de boom." },
    { text: "Heeft je boom nog kluit? Misschien overleeft hij in de tuin en gaat hij volgend jaar weer mee." },
    { text: "Leg de boom zo neer dat de stoep vrij blijft voor rolstoelen en kinderwagens." },
    { text: "Een boom met kunstsneeuw wordt niet overal meegenomen. Kijk op de site van je gemeente." },
  ],
  snoeiafval: [
    { text: "Bundel takken in bossen van maximaal 1,5 meter lang." },
    { text: "Bind takken samen met touw van natuurlijk materiaal, niet met ijzerdraad of plastic." },
    { text: "Leg snoeiafval zo neer dat de stoep vrij blijft." },
    { text: "Maak van een deel van je takken een stapel in de tuin: een schuilplek voor egels en insecten." },
    { text: "Ga je een heg snoeien? Kijk eerst of er vogels in broeden.", months: [3, 4, 5, 6, 7] },
  ],
  grofvuil: [
    { text: "Grofvuil wordt meestal alleen op afspraak opgehaald." },
    { text: "Nog bruikbaar? De kringloop komt grote spullen vaak gratis ophalen." },
    { text: "Koop je een nieuw apparaat? De winkel moet je oude, vergelijkbare apparaat gratis terugnemen." },
    { text: "Zet grofvuil pas buiten op de afgesproken dag en houd de stoep vrij." },
  ],
  kca: [
    { text: "Zet chemisch afval nooit los aan de straat. Geef het mee aan de chemokar of breng het naar de milieustraat." },
    { text: "Laat chemisch afval in de originele verpakking. Dan is duidelijk wat erin zit." },
    { text: "Spoel verfresten en verdunner nooit door de gootsteen of het toilet." },
    { text: "Batterijen en lampen kun je ook in veel supermarkten en bouwmarkten inleveren." },
    { text: "Medicijnen over? Die kun je meestal inleveren bij de apotheek." },
  ],
};
const DUO_TIPS = [
  { text: "Houd beide vakken van je duobak gescheiden: ze worden apart verwerkt." },
  { text: "Is één vak vol? Stop het niet bij het andere vak, maar bewaar het voor de volgende keer." },
];
const GENERAL_TIPS = [
  { text: "Zet je kliko de avond van tevoren of vóór 7:30 uur aan de weg, met de handgreep naar de straat." },
  { text: "Zorg dat het deksel dicht kan. Een overvolle kliko wordt soms niet geleegd." },
  { text: "Laat wat ruimte tussen de kliko's, dan kan de vuilniswagen ze makkelijker pakken." },
  { text: "Zet je kliko niet voor een lantaarnpaal of tussen geparkeerde auto's." },
  { text: "Haal je kliko na het legen snel weer binnen. Dan blijft de stoep vrij voor iedereen." },
  { text: "Twijfel je waar iets hoort? Zoek het op in de Afvalscheidingswijzer." },
  { text: "Harde wind voorspeld? Zet je kliko pas 's ochtends buiten, uit de wind.", months: [10, 11, 12, 1, 2, 3] },
  { text: "Rond de feestdagen verschuiven ophaaldagen soms. Kijk hier nog even voordat je de kliko buiten zet.", months: [12] },
];
const TIP_MS = 10 * 1000;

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
  tipBlock: document.getElementById("tip-block"),
  nextLabel: document.getElementById("next-label"),
  nextTip: document.getElementById("next-tip"),
  upcoming: document.getElementById("upcoming"),
  sourceNote: document.getElementById("source-note"),
  privacy: document.getElementById("privacy"),
  privacyBody: document.getElementById("privacy-body"),
  privacyOpen: document.getElementById("privacy-open"),
  privacyClose: document.getElementById("privacy-close"),
  privacyErase: document.getElementById("privacy-erase"),
  privacyErased: document.getElementById("privacy-erased"),
  privacyOk: document.getElementById("privacy-ok"),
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
  eraseId: 0,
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
      };
    }
  }
  const haystack = `${pickup.type} ${pickup.label}`.toLowerCase();
  const found = WASTE_TYPES.find((type) => type.match.test(haystack));
  return found || { key: pickup.type, name: pickup.label, long: pickup.label, color: "#8c928a" };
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

// dressed: met de versiering van het actieve feestdagthema (themes.js). Een hoedje steekt boven de kliko uit; de viewBox
// groeit dan mee, want Safari kapt een element met filter af op zijn eigen kader.
function binSvg(info, { open = false, dressed = false } = {}) {
  if (info.tree) {
    return `<svg viewBox="0 0 60 80" aria-hidden="true"><path d="M30 6 12 34h9L8 54h15L12 68h36L37 54h15L39 34h9Z" fill="${info.color}"/><path d="M30 6 12 34h9L8 54h15L12 68h18Z" fill="${shade(info.color, 18)}"/><rect x="26" y="66" width="8" height="10" rx="1.5" fill="#7a5a43"/></svg>`;
  }
  const body = info.color;
  const dark = shade(info.color, -34);
  const light = shade(info.color, 22);
  const { hat = "", badge = "" } = (dressed && activeTheme) || {};
  const lid = open
    ? `<g class="bin-lid is-open"><path d="M9 17 49 9" stroke="${dark}" stroke-width="6" stroke-linecap="round"/><path d="M46 8h6" stroke="${dark}" stroke-width="4" stroke-linecap="round"/>${hat && `<g transform="rotate(-11.5 28 13) translate(0 -2)">${hat}</g>`}</g>`
    : `<g class="bin-lid"><rect x="7" y="13" width="46" height="7" rx="3" fill="${dark}"/><rect x="46" y="9" width="8" height="5" rx="2" fill="${dark}"/>${hat}</g>`;
  return `<svg viewBox="${hat ? "0 -28 60 108" : "0 0 60 80"}" aria-hidden="true">
    <path d="M10 20h40l-4 50a4 4 0 0 1-4 3.6H18a4 4 0 0 1-4-3.6Z" fill="${body}"/>
    ${info.color2 ? `<path d="M30 20h20l-4 50a4 4 0 0 1-4 3.6H30Z" fill="${info.color2}"/><path d="M30 20v53.6" stroke="${dark}" stroke-width="1.4" opacity=".5"/>` : ""}
    <path d="M10 20h13l-2 53.6h-3a4 4 0 0 1-4-3.6Z" fill="${light}" opacity=".55"/>
    <path d="M17 30h26M18 40h24" stroke="${dark}" stroke-width="1.6" stroke-linecap="round" opacity=".35"/>
    ${badge}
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
  const eraseId = state.eraseId;
  try {
    const address = await lookupById(item.id);
    if (eraseId !== state.eraseId) return;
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
  const eraseId = state.eraseId;
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      if (eraseId !== state.eraseId) return;
      try {
        const address = await reverseGeocode(coords.latitude.toFixed(6), coords.longitude.toFixed(6));
        if (eraseId !== state.eraseId) return;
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

  // Kliko's aan de stoeprand (klikbaar: Arthur, Annabel, Sabine en Leon halen ze om de beurt op)
  cancelPickup();
  if (types.length) {
    els.curb.innerHTML = types
      .map((pickup, index) => {
        const done = pickup.day < now && !weekPickups.some((p) => p.info.key === pickup.info.key && p.day >= now);
        return `<button type="button" class="curb-bin${done ? " is-done" : ""}" style="--i:${index}" data-name="${escapeHtml(pickup.info.name)}" aria-label="Laat Arthur, Annabel, Sabine of Leon de ${escapeHtml(pickup.info.name)}-kliko ophalen">
          ${binSvg(pickup.info, { open: done, dressed: true })}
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
    startTips([]);
    els.nextTitle.textContent = "—";
    els.nextCopy.textContent = state.address ? "Er zijn geen komende ophaaldagen bekend voor dit adres." : "Kies een adres en we vertellen je wat je straks aan de straat zet.";
    return;
  }
  const sameDay = state.pickups.filter((p) => p.date === next.date);
  const types = uniqueByType(sameDay);
  const names = joinNames(types.map((p) => p.info.name));
  const diff = daysBetween(now, next.day);
  els.nextTitle.textContent = `${capitalize(relativeDay(next.day))}: ${names}`;
  els.nextCopy.textContent = diff === 0
    ? `Vandaag wordt ${names} opgehaald. Staat de kliko al buiten?`
    : diff === 1
      ? `Zet vanavond ${names} aan de straat, dan ben je morgenvroeg op tijd.`
      : `Op ${fmtLong.format(next.day)} wordt ${names} opgehaald.`;
  startTips(types.map((p) => p.info));
}

/* ---------- Wisselende tips ---------- */

const canHover = window.matchMedia("(hover: hover)");
const tipState = { key: null, tips: [], index: 0, timer: 0, fade: 0 };

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Tips voor de bakken van de eerstvolgende ophaaldag, met na elke drie een algemene tip. Seizoenstips gaan voorop.
function buildTips(infos, month) {
  const inSeason = (tip) => !tip.months || tip.months.includes(month);
  const pick = (tips, label) => tips.filter(inSeason).map((tip) => ({ ...tip, label }));
  const keys = [...new Set(infos.flatMap((info) => info.key.split("+")))].filter((key) => Object.hasOwn(TIPS, key));
  const specific = keys.flatMap((key) => pick(TIPS[key], WASTE_TYPES.find((type) => type.key === key).name));
  if (infos.some((info) => info.color2)) specific.push(...pick(DUO_TIPS, "Duobak"));
  const seasonFirst = (tips) => shuffle(tips).sort((a, b) => Boolean(b.months) - Boolean(a.months));
  const general = seasonFirst(pick(GENERAL_TIPS, ""));
  if (!specific.length) return general;
  const tips = [];
  seasonFirst(specific).forEach((tip, index) => {
    tips.push(tip);
    if (index % 3 === 2 && general.length) tips.push(general.shift());
  });
  return [...tips, ...general];
}

function showTip() {
  const tip = tipState.tips[tipState.index];
  els.nextLabel.textContent = tip.label ? `TIP · ${tip.label.toUpperCase()}` : "TIP";
  els.nextTip.textContent = tip.text;
  els.tipBlock.classList.remove("is-changing");
}

function nextTip() {
  // Niet wisselen als niemand kijkt of als de muis op de tip staat. Alleen met een echte muis: op een
  // touchscreen blijft :hover na een tik hangen en zou de tip stil blijven staan.
  if (document.hidden || (canHover.matches && els.tipBlock.matches(":hover"))) return;
  tipState.index = (tipState.index + 1) % tipState.tips.length;
  els.tipBlock.classList.add("is-changing");
  clearTimeout(tipState.fade);
  tipState.fade = setTimeout(showTip, 250);
}

// Wordt bij elke render aangeroepen; begint alleen opnieuw als de bakken of de maand veranderen
function startTips(infos) {
  const month = today().getMonth() + 1;
  const key = `${month}:${infos.map((info) => info.key).join(",")}`;
  if (key === tipState.key) return;
  clearInterval(tipState.timer);
  clearTimeout(tipState.fade);
  Object.assign(tipState, { key, tips: buildTips(infos, month), index: 0 });
  showTip();
  tipState.timer = setInterval(nextTip, TIP_MS);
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

/* ---------- Arthur, Annabel, Sabine en Leon: halen om de beurt een aangeklikte kliko op ---------- */

const COLLECTORS = [
  { id: "arthur", name: "Arthur", src: "aj-afvalman.svg" },
  { id: "annabel", name: "Annabel", src: "dochter-personage.svg" },
  { id: "sabine", name: "Sabine", src: "vrouw-personage.svg" },
  { id: "leon", name: "Leon", src: "papa-personage.svg" },
];
const COLLECTOR_KEY = "kliko-collector";
const pickupState = { busy: false, animations: [], timers: [], bin: null };
const collectorMarkup = {};
let collectorTurn = readCollectorTurn();
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

function readCollectorTurn() {
  try {
    const saved = localStorage.getItem(COLLECTOR_KEY);
    return Math.max(0, COLLECTORS.findIndex(({ id }) => id === saved));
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
    // Geen opslag beschikbaar: dan alleen om de beurt binnen dit bezoek.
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

    // Het personage is een stuk groter dan de kliko; de rechterhand (≈ 95% van de breedte) pakt de linkerrand.
    // Gerekend vanaf de breedte: de hoogte van de kliko verschilt met en zonder feesthoedje.
    const height = binBox.width * (80 / 60) * 1.75;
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
  applyTheme();
  renderIntro();
  renderWeek();
  renderBins();
  renderNext();
  renderUpcoming();
}

/* ---------- Gegevens wissen ---------- */

// Wist alles wat de app in de browser bewaart en zet het scherm terug naar "geen adres". Bewust zonder herladen:
// dan zou de app bij een eerder gegeven locatietoestemming het adres meteen weer opzoeken en bewaren.
function eraseData() {
  try {
    [STORAGE_KEY, PICKUP_CACHE_KEY, COLLECTOR_KEY].forEach((key) => localStorage.removeItem(key));
  } catch {
    els.privacyErased.textContent = "Wissen is niet gelukt. Verwijder de gegevens van deze website in je browser.";
    return;
  }
  // Lopende zoekopdrachten en verzoeken mogen het adres niet alsnog terugzetten
  state.eraseId += 1;
  state.requestId += 1;
  clearTimeout(state.suggestTimer);
  state.suggestController?.abort();
  document.body.classList.remove("is-loading");
  state.address = null;
  state.pickups = [];
  collectorTurn = 0;
  els.input.value = "";
  closeSuggestions();
  showNotice("");
  resetHeader();
  els.addressLine.textContent = "—";
  els.sourceNote.textContent = "";
  // Een link met ?adres= zou het adres bij verversen terugbrengen
  if (location.search) history.replaceState(null, "", location.pathname);
  render();
  els.privacyErased.textContent = "Klaar, alles op dit apparaat is gewist. Mag de app je locatie gebruiken? Dan zoekt hij bij een volgend bezoek weer een adres voor je op.";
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
  const eraseId = state.eraseId;
  try {
    const address = await searchAddress(text);
    if (eraseId !== state.eraseId) return;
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

// Privacy-uitleg: sluiten met de knoppen, Escape (standaard bij <dialog>) of een klik ernaast
els.privacyOpen.addEventListener("click", () => {
  els.privacy.showModal();
  els.privacyBody.scrollTop = 0;
  els.privacyErased.textContent = "";
});
els.privacyClose.addEventListener("click", () => els.privacy.close());
els.privacyErase.addEventListener("click", eraseData);
els.privacyOk.addEventListener("click", () => els.privacy.close());
els.privacy.addEventListener("click", (event) => {
  if (event.target !== els.privacy) return;
  const box = els.privacy.getBoundingClientRect();
  const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
  if (!inside) els.privacy.close();
});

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
// Vangnet naast touch-action in styles.css: Safari op iOS laat knijpzoomen anders op sommige plekken toch toe.
// De gesture-events bestaan alleen in Safari.
for (const type of navigator.maxTouchPoints ? ["gesturestart", "gesturechange"] : []) {
  document.addEventListener(type, event => event.preventDefault(), { passive: false });
}
document.addEventListener("touchmove", event => {
  if (event.touches.length > 1 && event.cancelable) event.preventDefault();
}, { passive: false });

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
