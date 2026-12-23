"use strict";

/* Feestdagthema's: op vaste of berekende data krijgen de kleuren, het straatbeeld en de kliko's een feestelijk jasje.
   Gebruikt addDays/toIso/today uit app.js; dat mag, want alles hier wordt pas aangeroepen als app.js draait.
   Uitproberen kan met ?thema=kerst (of een andere sleutel hieronder), en ?thema=geen zet ze uit. */

/* ---------- Datums ---------- */

const day = (year, month, date) => new Date(year, month - 1, date);

// Eerste paasdag (gregoriaans, methode van Meeus/Jones/Butcher)
function easter(year) {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const g = Math.floor((8 * b + 13) / 25);
  const h = (19 * a + b - d - g + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return day(year, Math.floor(n / 31), (n % 31) + 1);
}

// De zoveelste zondag van een maand
function nthSunday(year, month, nth) {
  const first = day(year, month, 1);
  return addDays(first, ((7 - first.getDay()) % 7) + (nth - 1) * 7);
}

// Koningsdag schuift naar 26 april als de 27e een zondag is
function kingsDay(year) {
  const date = day(year, 4, 27);
  return date.getDay() === 0 ? addDays(date, -1) : date;
}

// Landelijke intocht van Sinterklaas: de eerste zaterdag na 11 november
function sintArrival(year) {
  const date = day(year, 11, 12);
  return addDays(date, (6 - date.getDay() + 7) % 7);
}

// Islamitische datum volgens de Umm al-Qura-kalender. Plaatselijk kan het feest een dag eerder of later vallen.
function islamicDate(date) {
  try {
    const format = new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "numeric" });
    if (format.resolvedOptions().calendar !== "islamic-umalqura") return null;
    const part = (type) => Number(format.formatToParts(date).find((p) => p.type === type).value);
    return { month: part("month"), day: part("day") };
  } catch {
    return null;
  }
}

/* ---------- Tekenhulpjes (straatbeeld: viewBox 1200 × 300; op een telefoon is alleen x ≈ 330–870 zichtbaar) ---------- */

const HEART = "M0 4C-3-3-12-1-9 7-7 11-3 13 0 17 3 13 7 11 9 7 12-1 3-3 0 4Z";

// Koord tussen twee daken, met om de zoveel stukken een versiering
function garland(count, draw, stroke = "#6b5b4d") {
  const [x0, y0, cx, cy, x1, y1] = [275, 58, 606, 100, 938, 64];
  const items = Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count;
    const x = (1 - t) ** 2 * x0 + 2 * t * (1 - t) * cx + t ** 2 * x1;
    const y = (1 - t) ** 2 * y0 + 2 * t * (1 - t) * cy + t ** 2 * y1;
    return `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${draw(i)}</g>`;
  });
  return `<path d="M${x0} ${y0}Q${cx} ${cy} ${x1} ${y1}" fill="none" stroke="${stroke}" stroke-width="2"/>${items.join("")}`;
}

const pick = (list, index) => list[index % list.length];
const bunting = (colors) => garland(24, (i) => `<path d="M-10 0h20L0 21Z" fill="${pick(colors, i)}"/>`);
const lights = (colors) => garland(26, (i) => `<circle class="twinkle" style="--i:${i % 5}" cy="6" r="5" fill="${pick(colors, i)}"/>`, "#38473f");
const at = (points, draw) => points.map(([x, y, ...rest], i) => `<g transform="translate(${x} ${y})">${draw(i, ...rest)}</g>`).join("");

// Plekken in de twee bomen
const TREE_SPOTS = [[402, 134], [430, 126], [416, 160], [446, 156], [462, 178], [394, 160], [776, 142], [800, 146], [784, 168], [806, 166]];
const inTrees = (draw) => at(TREE_SPOTS, draw);

function stars(color = "#fff6d5") {
  const spots = [[60, 40], [180, 28], [345, 46], [400, 88], [455, 34], [530, 58], [590, 26], [655, 50], [745, 30], [800, 74], [845, 40], [1010, 34], [1150, 46]];
  return at(spots, (i) => `<circle class="twinkle" style="--i:${i % 5}" r="${1.6 + (i % 3) * 0.6}" fill="${color}"/>`);
}

const crescent = (x, y) => `<path transform="translate(${x} ${y})" d="M10-27a28 28 0 1 0 0 54 22 22 0 1 1 0-54Z" fill="#ffe9a8"/>`;
const sun = (x, y) => `<circle cx="${x}" cy="${y}" r="46" fill="#ffe08a" opacity=".35"/><circle cx="${x}" cy="${y}" r="30" fill="#ffd76a"/>`;

function flower(petal, heart = "#f6c945") {
  const petals = [0, 72, 144, 216, 288].map((angle) => `<ellipse cy="-5" rx="3.6" ry="5" transform="rotate(${angle})" fill="${petal}"/>`).join("");
  return `${petals}<circle r="3" fill="${heart}"/>`;
}

// Bloemen langs de stoep
const flowerBed = (colors) => at([[372, 196], [390, 192], [478, 194], [500, 197], [722, 196], [744, 192], [828, 193], [846, 197], [24, 194], [186, 196], [1028, 195], [1186, 194]],
  (i) => `<path d="M0 0V16" stroke="#5f8f4e" stroke-width="2.4"/><g transform="scale(1.25)">${flower(pick(colors, i))}</g>`);

// Vlag aan de gevel; dir = 1 naar rechts, -1 naar links
function houseFlag(x, y, dir, { half = false, pennant = false } = {}) {
  const drop = half ? 34 : 0;
  return `<g transform="translate(${x} ${y}) scale(${dir} 1)">
    <path d="M0 84V-22" stroke="#8b6c55" stroke-width="4" stroke-linecap="round"/><circle cy="-24" r="4" fill="${pennant ? "#f28a1c" : "#d9b45b"}"/>
    <g class="flag" transform="translate(2 ${drop - 18})"><path d="M0 0h52v11H0z" fill="#ad1d2b"/><path d="M0 11h52v11H0z" fill="#fff"/><path d="M0 22h52v11H0z" fill="#1e4785"/></g>
    ${pennant ? '<path d="M2-22c22-8 36 4 60-5-20 13-38 4-60 10Z" fill="#f28a1c"/>' : ""}
  </g>`;
}
const houseFlags = (options) => houseFlag(364, 128, 1, options) + houseFlag(846, 128, -1, options);

const SNOW = `<path d="M22 134 110 66l88 68-8 4-80-60-80 60ZM186 116l89-65 89 65-10 2-79-53-79 53ZM844 130l94-72 94 72-8 3-86-62-86 62ZM1022 118l84-62 84 62-10 2-74-51-74 51Z" fill="#fff"/>
  <path d="M384 140a38 38 0 0 1 72-4q-10-7-18 0-9-8-18 1-9-8-18 1-8-5-18 2ZM762 146a30 30 0 0 1 56 0q-7-6-14 0-7-6-14 0-7-6-14 0-6-5-14 0Z" fill="#fff"/>
  <path d="M0 212V204q60-10 130-3t150-2 170 3 160-4 150 4 160-3 140 3 140-1v11Z" fill="#fff"/>`;

function firework(x, y, color, index, size = 1) {
  const rays = Array.from({ length: 12 }, (_, i) => `<path d="M0-12V-${i % 2 ? 26 : 36}" transform="rotate(${i * 30})"/>`).join("");
  return `<g transform="translate(${x} ${y}) scale(${size})"><g class="firework" style="--i:${index}" stroke="${color}" stroke-width="3.4" stroke-linecap="round">${rays}</g></g>`;
}

function lantern(color, size = 1) {
  return `<g transform="scale(${size})"><circle cy="20" r="20" fill="${color}" opacity=".25"/><path d="M0 0v7" stroke="#e9d9a8" stroke-width="1.6"/><path d="M-6 7H6l5 8-3 16H-8l-3-16Z" fill="${color}"/><path d="M-6 7H6M-8 31H8M-11 15h22" stroke="#7b5a2a" stroke-width="1.8" stroke-linecap="round"/><path d="M0 16c4 5 3 9 0 10-3-1-4-5 0-10Z" fill="#fff6d5"/></g>`;
}

const pumpkin = '<ellipse cx="-8" cy="0" rx="9" ry="12" fill="#d96f1d"/><ellipse cx="8" cy="0" rx="9" ry="12" fill="#d96f1d"/><ellipse rx="10" ry="13" fill="#ef8a2c"/><path d="M0-12q0-6 5-7" stroke="#5b7a3a" stroke-width="3.4" stroke-linecap="round" fill="none"/><path d="m-9-4 4-4 3 5ZM9-4 5-8 2-3ZM-9 3q9 8 18 0-3 7-9 7t-9-7Z" fill="#4a2410"/>';
const bat = '<path d="M0 2C-3-5-6-3-6 0-12-8-20-8-28-4c6 1 7 4 7 8 5-3 9-1 11 3 3-3 7-2 10 3 3-5 7-6 10-3 2-4 6-6 11-3 0-4 1-7 7-8-8-4-16-4-22 4 0-3-3-5-6 2Z" fill="#241c31"/>';
const present = (box, ribbon) => `<path d="M-13-14h26V8h-26Z" fill="${box}"/><path d="M-3-14h6V8h-6ZM-13-6h26v4h-26Z" fill="${ribbon}"/><path d="M0-14c-3-9-12-8-10-3 1 3 6 3 10 3 4 0 9 0 10-3 2-5-7-6-10 3Z" fill="none" stroke="${ribbon}" stroke-width="3"/>`;
const egg = (color, band) => `<path d="M0-11c6 0 9 8 9 13a9 9 0 0 1-18 0c0-5 3-13 9-13Z" fill="${color}"/><path d="m-8 1 4-3 4 3 4-3 4 3" fill="none" stroke="${band}" stroke-width="2.4" stroke-linejoin="round"/>`;
const paw = (color) => `<ellipse cy="13" rx="6.5" ry="5" fill="${color}"/><circle cx="-7.5" cy="6" r="2.7" fill="${color}"/><circle cx="-2.8" cy="2.5" r="2.8" fill="${color}"/><circle cx="2.8" cy="2.5" r="2.8" fill="${color}"/><circle cx="7.5" cy="6" r="2.7" fill="${color}"/>`;
const dove = '<path d="M-24 2C-14 6-8 2-4-2-10-12-8-20-2-26 2-16 10-14 12-6c4-4 10-4 12 0l6 2-6 3C20 10 8 14-4 9-10 7-18 8-24 2Z" fill="#fff"/><circle cx="21" cy="-4" r="1.5" fill="#46545c"/>';

/* Hoedjes staan op het deksel (viewBox van de kliko: deksel op y = 13, midden x ≈ 28) en mogen tot y = -27 komen */
const HATS = {
  santa: '<path d="M13 9C15-6 24-17 36-17c8 0 14 8 14 17-5-5-8-6-11-5 3 5 4 9 4 14Z" fill="#c8302f"/><circle cx="50" cy="1" r="5" fill="#fff"/><rect x="9" y="6" width="38" height="8" rx="4" fill="#fff"/>',
  party: '<path d="M28-20 41 13H15Z" fill="#7a5bd0"/><path d="m24-9 11 6 2 6-17-9ZM19 2l18 10h-8L17 6Z" fill="#ffd34d"/><circle cx="28" cy="-20" r="5" fill="#ff7a59"/>',
  jester: '<path d="M12 13C12 0 6-4 0-5 8-15 20-12 22-3 22-13 25-20 28-22c3 2 6 9 6 19 2-9 14-12 22-2-6 1-12 5-12 18Z" fill="#d7372f"/><path d="M22 13C20 0 22-16 28-22c6 6 8 22 6 35Z" fill="#f7c62f"/><path d="M34 13C35 6 35 2 34-3 36-12 48-15 56-5c-6 1-12 5-12 18Z" fill="#2f8f4e"/><circle cx="3" cy="-4" r="3.6" fill="#ffe28a"/><circle cx="28" cy="-22" r="3.6" fill="#ffe28a"/><circle cx="54" cy="-4" r="3.6" fill="#ffe28a"/>',
  bunny: '<path d="M22 13C12 0 12-22 18-25c6 1 9 20 9 38ZM34 13c10-13 10-35 4-38-6 1-9 20-9 38Z" fill="#fff"/><path d="M22 9c-5-9-6-23-4-28 3 3 5 16 6 28ZM34 9c5-9 6-23 4-28-3 3-5 16-6 28Z" fill="#f5b5c0"/>',
  crown: '<path d="M11 13 7-10l12 9 9-15 9 15 12-9-4 23Z" fill="#f28a1c"/><path d="M11 13 10 7h36l-1 6Z" fill="#d96f0c"/><circle cx="7" cy="-10" r="3" fill="#ffd34d"/><circle cx="28" cy="-16" r="3.4" fill="#ffd34d"/><circle cx="49" cy="-10" r="3" fill="#ffd34d"/>',
  flag: '<path d="M20 13V-24" stroke="#8b6c55" stroke-width="2.4" stroke-linecap="round"/><path d="M21-23h28v6H21Z" fill="#ad1d2b"/><path d="M21-17h28v6H21Z" fill="#fff"/><path d="M21-11h28v6H21Z" fill="#1e4785"/>',
  cat: '<path d="M9 13 11-9 26 7v6ZM47 13 45-9 30 7v6Z" fill="#6a5140"/><path d="m13 8 1-10 7 9ZM43 8 42-2l-7 9Z" fill="#f0b6a8"/>',
  witch: '<path d="M16 9C22-2 22-14 36-24c-1 8 3 14 5 33Z" fill="#33274a"/><ellipse cx="28" cy="10" rx="25" ry="4.5" fill="#33274a"/><path d="M17 3q12 5 22 0l1 6q-12 4-25 0Z" fill="#ef8a2c"/>',
  mitre: '<path d="M12 13C8-4 18-18 28-26 38-18 48-4 44 13Z" fill="#b8232f"/><path d="M26-22h4V7h-4ZM17-9h22v4H17Z" fill="#f3c64a"/><path d="M11 7h34l-1 6H12Z" fill="#f3c64a"/>',
  bouquet: `<path d="M28 13V-2M28 13 17 1M28 13 39 1" stroke="#5f8f4e" stroke-width="2.4" stroke-linecap="round"/><g transform="translate(28 -8) scale(1.35)">${flower("#e8648c")}</g><g transform="translate(15 0) scale(1.1)">${flower("#f7a8bd")}</g><g transform="translate(41 0) scale(1.1)">${flower("#fff")}</g>`,
};
const BADGES = {
  heart: `<g transform="translate(29 42) scale(1.15)"><path d="${HEART}" fill="#fff" opacity=".92"/></g>`,
  moustache: '<circle cx="21" cy="35" r="2.6" fill="#22302c"/><circle cx="37" cy="35" r="2.6" fill="#22302c"/><path d="M29 46c-4-5-10-4-12 0-1 2-4 3-6 1 1 7 13 9 18 3 5 6 17 4 18-3-2 2-5 1-6-1-2-4-8-5-12 0Z" fill="#4a3426"/>',
  cat: '<circle cx="21" cy="38" r="2.6" fill="#22302c"/><circle cx="37" cy="38" r="2.6" fill="#22302c"/><path d="m26 44h6l-3 3Z" fill="#f0b6a8"/><path d="M29 47q-3 5-6 2M29 47q3 5 6 2M20 45l-8-2M20 48l-8 1M38 45l8-2M38 48l8 1" stroke="#22302c" stroke-width="1.5" stroke-linecap="round" fill="none"/>',
};

/* ---------- De thema's ----------
   period(jaar) → [begin, einde] van de periode; feast(jaar) → [begin, einde] van de feestdag(en) zelf (standaard gelijk).
   Vallen thema's samen, dan gaat de feestdag zelf vóór een aanloopperiode, en daarna de volgorde van deze lijst.
   Kleuren staan in themes.css onder [data-theme="…"]. */

const EID = {
  look: "eid",
  sky: () => stars() + crescent(640, 52),
  street: () => garland(11, (i) => lantern(pick(["#e2a83d", "#3f9c93", "#c9673f"], i), 0.95), "#e9d9a8"),
};

const THEMES = [
  {
    key: "oudnieuw", emoji: "🎆", paper: "#f3f1f0",
    period: (y) => [day(y, 12, 29), day(y + 1, 1, 2)], feast: (y) => [day(y, 12, 31), day(y + 1, 1, 1)],
    greeting: (date) => (date.getMonth() === 0 ? "Gelukkig nieuwjaar!" : "Een goed uiteinde en alvast een gelukkig nieuwjaar!"),
    hat: HATS.party, particles: ["confetti", ["#ffd34d", "#ff7a59", "#7fd1c7", "#c9b6ff"]],
    sky: () => stars() + firework(480, 62, "#ffd34d", 0, 1.15) + firework(610, 48, "#ff8a6b", 1) + firework(735, 66, "#8fe0d5", 2, 1.1) + firework(180, 52, "#c9b6ff", 3) + firework(1020, 48, "#ffd34d", 4),
  },
  {
    key: "valentijn", emoji: "💌", paper: "#faf1ef",
    period: (y) => [day(y, 2, 11), day(y, 2, 14)], feast: (y) => [day(y, 2, 14), day(y, 2, 14)],
    greeting: (date, feast) => (feast ? "Fijne Valentijnsdag!" : "Bijna Valentijnsdag"),
    badge: BADGES.heart, particles: ["heart", ["#d9486a", "#ee8aa0", "#f6b8c4"]],
    street: () => garland(18, (i) => `<path d="${HEART}" fill="${pick(["#d9486a", "#f3a3b4", "#fff"], i)}"/>`) + inTrees((i) => `<g transform="scale(.7)"><path d="${HEART}" fill="${pick(["#d9486a", "#f6b8c4"], i)}"/></g>`),
  },
  {
    key: "carnaval", emoji: "🎭", paper: "#f8f3e4",
    period: (y) => [addDays(easter(y), -51), addDays(easter(y), -47)], feast: (y) => [addDays(easter(y), -49), addDays(easter(y), -47)],
    greeting: () => "Alaaf! Fijne carnaval!",
    hat: HATS.jester, particles: ["confetti", ["#d7372f", "#f7c62f", "#2f8f4e"]],
    street: () => bunting(["#d7372f", "#f7c62f", "#2f8f4e"]),
  },
  {
    key: "pasen", emoji: "🐣", paper: "#f6f4e6",
    period: (y) => [addDays(easter(y), -7), addDays(easter(y), 1)], feast: (y) => [easter(y), addDays(easter(y), 1)],
    greeting: (date, feast) => (feast ? "Vrolijk Pasen!" : "Alvast vrolijk Pasen!"),
    hat: HATS.bunny,
    street: () => inTrees((i) => `<g transform="scale(.8)">${egg(pick(["#f7d154", "#f2a0b5", "#8cc7d8", "#b9a1dc"], i), "#fff")}</g>`)
      + flowerBed(["#f7c62f", "#f2a0b5", "#fff"])
      + at([[540, 200], [566, 203], [664, 202], [690, 199]], (i) => egg(pick(["#8cc7d8", "#f7d154", "#b9a1dc", "#f2a0b5"], i), "#fff")),
  },
  {
    key: "koningsdag", emoji: "👑", paper: "#fbf1e2",
    period: (y) => [addDays(kingsDay(y), -3), kingsDay(y)], feast: (y) => [kingsDay(y), kingsDay(y)],
    greeting: (date, feast) => (feast ? "Fijne Koningsdag!" : "Bijna Koningsdag!"),
    hat: HATS.crown, particles: ["confetti", ["#f28a1c", "#ffb35c", "#ad1d2b", "#fff", "#1e4785"]],
    street: () => houseFlags({ pennant: true }) + bunting(["#f28a1c", "#ffb35c"]),
  },
  {
    // Bewust ingetogen: vlag halfstok, geen hoedjes en niets dat beweegt of dwarrelt
    key: "dodenherdenking", paper: "#f2f1ec",
    period: (y) => [day(y, 5, 4), day(y, 5, 4)],
    greeting: () => "Vandaag herdenken we. Om 20.00 uur zijn we twee minuten stil.",
    street: () => houseFlags({ half: true }),
  },
  {
    key: "bevrijdingsdag", emoji: "🕊️", paper: "#f3f3ee",
    period: (y) => [day(y, 5, 5), day(y, 5, 5)],
    greeting: () => "Fijne Bevrijdingsdag! Vandaag vieren we de vrijheid.",
    hat: HATS.flag, particles: ["confetti", ["#ad1d2b", "#fff", "#1e4785"]],
    street: () => houseFlags() + bunting(["#ad1d2b", "#fff", "#1e4785"]),
  },
  {
    key: "moederdag", emoji: "💐", paper: "#faf2ef",
    period: (y) => [addDays(nthSunday(y, 5, 2), -2), nthSunday(y, 5, 2)], feast: (y) => [nthSunday(y, 5, 2), nthSunday(y, 5, 2)],
    greeting: (date, feast) => (feast ? "Fijne Moederdag! Zet jij vandaag de kliko buiten?" : "Zondag is het Moederdag"),
    hat: HATS.bouquet, particles: ["petal", ["#f3a3b4", "#f7c9d3", "#fff"]],
    street: () => inTrees((i) => flower(pick(["#f3a3b4", "#fff"], i))) + flowerBed(["#e8648c", "#f7a8bd", "#fff"]),
  },
  {
    key: "hemelvaart", emoji: "🌅", paper: "#f8f3e8",
    period: (y) => [addDays(easter(y), 39), addDays(easter(y), 39)],
    greeting: () => "Fijne Hemelvaartsdag!",
    sky: () => sun(600, 96) + '<g class="floaty" fill="none"><path d="M690 92c-26-18-32-34-30-46a30 30 0 0 1 60 0c2 12-4 28-30 46Z" fill="#d9674a"/><path d="M690 92c-12-18-14-34-12-46 1-20 6-30 12-30s11 10 12 30c2 12 0 28-12 46Z" fill="#f7d98c"/><path d="m682 92 2 12m14-12-2 12" stroke="#6b5b4d" stroke-width="1.6"/><path d="M683 104h14v9h-14Z" fill="#8b6c55"/></g>',
    street: () => flowerBed(["#fff", "#f7c62f"]),
  },
  {
    key: "pinksteren", emoji: "🌼", paper: "#f6f4e8",
    period: (y) => [addDays(easter(y), 48), addDays(easter(y), 50)], feast: (y) => [addDays(easter(y), 49), addDays(easter(y), 50)],
    greeting: () => "Fijne pinksterdagen!",
    sky: () => sun(735, 62) + at([[520, 62], [612, 84]], (i) => `<g class="floaty" style="--i:${i}">${dove}</g>`),
    street: () => flowerBed(["#fff", "#f7c62f", "#e0607a"]),
  },
  {
    key: "suikerfeest", emoji: "🌙", paper: "#f4f2ea", ...EID,
    active: (date) => { const d = islamicDate(date); return d?.month === 10 && d.day <= 3; },
    greeting: () => "Eid Mubarak! Fijn Suikerfeest!",
  },
  {
    key: "offerfeest", emoji: "🌙", paper: "#f4f2ea", ...EID,
    active: (date) => { const d = islamicDate(date); return d?.month === 12 && d.day >= 10 && d.day <= 12; },
    greeting: () => "Eid Mubarak! Fijn Offerfeest!",
  },
  {
    key: "vaderdag", emoji: "👔", paper: "#f1f3f0",
    period: (y) => [addDays(nthSunday(y, 6, 3), -2), nthSunday(y, 6, 3)], feast: (y) => [nthSunday(y, 6, 3), nthSunday(y, 6, 3)],
    greeting: (date, feast) => (feast ? "Fijne Vaderdag! Papa mag vandaag blijven zitten." : "Zondag is het Vaderdag"),
    badge: BADGES.moustache,
    street: () => bunting(["#2f5d7c", "#8fb6cc", "#f4e7c4"]),
  },
  {
    key: "dierendag", emoji: "🐾", paper: "#f7f2e8",
    period: (y) => [day(y, 10, 4), day(y, 10, 4)],
    greeting: () => "Fijne Dierendag!",
    hat: HATS.cat, badge: BADGES.cat,
    street: () => garland(16, (i) => paw(pick(["#8a5a3c", "#c98a4b", "#5e6f66"], i))),
  },
  {
    key: "halloween", emoji: "🎃", paper: "#f5efe6",
    period: (y) => [day(y, 10, 25), day(y, 10, 31)], feast: (y) => [day(y, 10, 31), day(y, 10, 31)],
    greeting: (date, feast) => (feast ? "Griezelig fijne Halloween!" : "Bijna Halloween…"),
    hat: HATS.witch,
    sky: () => `${stars()}<circle cx="655" cy="62" r="36" fill="#ffe2a0"/>${at([[560, 56], [668, 74], [744, 46], [440, 66], [190, 40], [1030, 40]], (i) => `<g class="floaty" style="--i:${i}"><g transform="scale(${i % 2 ? 0.8 : 1.05})">${bat}</g></g>`)}`,
    street: () => at([[380, 196], [500, 197], [724, 197], [836, 196], [70, 197], [226, 197], [1072, 197]], () => pumpkin),
  },
  {
    key: "sintmaarten", emoji: "🏮", paper: "#f5f0e6",
    period: (y) => [day(y, 11, 11), day(y, 11, 11)],
    greeting: () => "Sint-Maarten: vanavond komen de lampionnen langs!",
    sky: () => stars() + crescent(620, 42),
    street: () => garland(13, (i) => lantern(pick(["#ef8a2c", "#e2574c", "#f3c64a", "#6fb07f"], i))),
  },
  {
    key: "sinterklaas", emoji: "🎁", paper: "#f7f0e8",
    period: (y) => [sintArrival(y), day(y, 12, 5)], feast: (y) => [day(y, 12, 5), day(y, 12, 5)],
    greeting: (date, feast) => (feast ? "Fijne pakjesavond!" : "Sinterklaas is in het land!"),
    hat: HATS.mitre, particles: ["pepernoot", ["#a9683a", "#8f5229", "#c98a4b"]],
    sky: () => `${stars()}<circle cx="650" cy="56" r="30" fill="#ffe9b8"/>`,
    street: () => at([[384, 199], [494, 199], [520, 199], [728, 199], [838, 199], [80, 199], [1076, 199]], (i) => present(...pick([["#b8232f", "#f3c64a"], ["#4d6b9a", "#fff"], ["#f3c64a", "#b8232f"], ["#5f8f6a", "#fff"]], i))),
  },
  {
    key: "kerst", emoji: "🎄", paper: "#f3f4ef",
    period: (y) => [day(y, 12, 6), day(y, 12, 28)], feast: (y) => [day(y, 12, 24), day(y, 12, 26)],
    greeting: (date) => (date.getDate() < 25 ? "Alvast fijne kerstdagen!" : "Fijne kerstdagen!"),
    hat: HATS.santa, particles: ["snow", ["#fff"]],
    street: () => SNOW + lights(["#e2574c", "#f3c64a", "#5fa777", "#5b8fc4"]) + inTrees((i) => `<circle r="5" fill="${pick(["#c8302f", "#f3c64a", "#fff"], i)}"/>`),
  },
];

/* ---------- Kiezen en tonen ---------- */

let activeTheme = null;
const themeEls = {
  sky: document.getElementById("theme-sky"),
  street: document.getElementById("theme-street"),
  particles: document.getElementById("theme-particles"),
  greeting: document.getElementById("theme-greeting"),
  color: document.querySelector('meta[name="theme-color"]'),
};
const DEFAULT_PAPER = themeEls.color.content;
const forcedTheme = new URLSearchParams(location.search).get("thema");

const inRange = (range, date) => {
  if (!range) return false;
  // Een periode kan over de jaarwisseling lopen, dus kijk ook naar die van vorig jaar
  return [date.getFullYear(), date.getFullYear() - 1].some((year) => {
    const [from, to] = range(year);
    return date >= from && date <= to;
  });
};
const isFeast = (theme, date) => (theme.active ? theme.active(date) : inRange(theme.feast || theme.period, date));

function themeFor(date) {
  return THEMES.find((theme) => isFeast(theme, date)) || THEMES.find((theme) => inRange(theme.period, date)) || null;
}

function particlesHtml([kind, colors]) {
  return Array.from({ length: 22 }, (_, i) => {
    // Vaste, maar willekeurig ogende spreiding: zo verspringt er niets bij opnieuw tekenen
    const left = (i * 61.8) % 100;
    const duration = 7 + ((i * 37) % 60) / 10;
    const delay = -((i * 53) % 130) / 10;
    const scale = 0.7 + ((i * 29) % 7) / 10;
    const shape = kind === "heart" ? `<svg viewBox="-11 -2 22 20"><path d="${HEART}" fill="currentColor"/></svg>` : "";
    return `<span class="particle is-${kind}" style="left:${left.toFixed(1)}%;color:${pick(colors, i)};--scale:${scale};animation-duration:${duration}s;animation-delay:${delay}s">${shape}</span>`;
  }).join("");
}

function applyTheme() {
  const date = today();
  const forced = forcedTheme && THEMES.find((theme) => theme.key === forcedTheme.toLowerCase());
  const theme = forcedTheme === "geen" ? null : forced || themeFor(date);

  // De groet kan binnen een thema veranderen (aanloop → feestdag), de rest niet
  themeEls.greeting.hidden = !theme;
  themeEls.greeting.innerHTML = theme
    ? `${theme.emoji ? `<span aria-hidden="true">${theme.emoji}</span>` : ""}${theme.greeting(date, theme === forced || isFeast(theme, date))}`
    : "";
  if (theme === activeTheme) return;

  activeTheme = theme;
  if (theme) document.documentElement.dataset.theme = theme.look || theme.key;
  else delete document.documentElement.dataset.theme;
  themeEls.color.content = theme?.paper || DEFAULT_PAPER;
  document.documentElement.style.setProperty("--paper", themeEls.color.content);
  themeEls.sky.innerHTML = theme?.sky?.() || "";
  themeEls.street.innerHTML = theme?.street?.() || "";
  themeEls.particles.innerHTML = theme?.particles ? particlesHtml(theme.particles) : "";
}
