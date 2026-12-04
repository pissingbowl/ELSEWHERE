// Extra cabinet looks. Each draws one vessel in a 100 x 100 box, filled from the pair's shared miles.
// app.js calls LOOKS[id].svg(v, p, i, size, h) for the cabinet, vessel and postcard pages, lists LOOK_MENU in the
// Display menu, and uses LOOKS[id].done as the tile's word for a full vessel. Motion lives in brand.css: every look
// idles on its own, answers the phone's tilt through --tx and --ty, and plays a shake when body.shaking is set.
const SUN = "#FF5A1F", SKY = "#3D8BFF", DAYL = "#FFD23F", MEADOW = "#19B36B", BLOOM = "#FF7AB6", INK = "#14162B";

const r2 = (n) => Math.round(n * 100) / 100;
function hash(s) {
  let h = 2166136261;
  for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967296;
}
const uid = (v, i, tag) => "lk" + tag + String(v.id || "v").replace(/[^a-zA-Z0-9]/g, "") + i;

// Where the shape is: a coarse grid of the cells it covers (for pixel art) and its bounding box (for water and contours).
const shapeCache = {};
function shapeOf(v) {
  const key = (v.id || "") + ":" + v.d.length;
  if (shapeCache[key]) return shapeCache[key];
  const N = 14, c = 100 / N, cells = [];
  let x0 = 100, x1 = 0, y0 = 100, y1 = 0;
  try {
    const ctx = document.createElement("canvas").getContext("2d"), path = new Path2D(v.d);
    const inside = (x, y) => ctx.isPointInPath(path, x, y);
    for (let y = 1; y < 100; y += 2) for (let x = 1; x < 100; x += 2) {
      if (inside(x, y)) { x0 = Math.min(x0, x - 1); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y - 1); y1 = Math.max(y1, y + 1); }
    }
    for (let r = 0; r < N; r++) for (let q = 0; q < N; q++) {
      const x = q * c + c / 2, y = r * c + c / 2, o = c / 3;
      if (inside(x, y) || inside(x - o, y - o) || inside(x + o, y - o) || inside(x - o, y + o) || inside(x + o, y + o)) cells.push([q, r]);
    }
  } catch (err) { /* no canvas: fall back to the whole box */ }
  if (x1 <= x0) { x0 = 10; x1 = 90; y0 = 10; y1 = 90; }
  return (shapeCache[key] = { N, c, cells, x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
}

const wrap = (size, cls, inner, extra = "") =>
  '<svg viewBox="0 0 100 100" width="' + size + '" height="' + size + '" class="v-svg ' + cls + '" style="overflow:visible" aria-hidden="true"' + extra + ">" + inner + "</svg>";

// ---------------------------------------------------------------- Snow globes
function snow(v, p, i, size, h) {
  const fb = h.fillBox(v, p, 28, 0.44);
  let flakes = "";
  for (let k = 0; k < 9; k++) {
    const a = hash(v.id + "fa" + k) * Math.PI * 2, rad = 6 + hash(v.id + "fr" + k) * 26;
    const x = r2(50 + Math.cos(a) * rad), y = r2(46 + Math.sin(a) * rad * 0.9);
    const dur = (2.6 + hash(v.id + "fd" + k) * 2.4).toFixed(1), del = (-hash(v.id + "fl" + k) * 5).toFixed(1);
    const dx = Math.round((hash(v.id + "fx" + k) - 0.5) * 24);
    flakes += '<circle class="lk-flake" cx="' + x + '" cy="' + y + '" r="' + (1 + hash(v.id + "fs" + k) * 0.9).toFixed(2) + '" fill="#FFFFFF" style="--dx:' + dx + 'px;animation-duration:' + dur + "s;animation-delay:" + del + 's"/>';
  }
  const inner =
    '<g class="lk-sway" style="animation-delay:' + (-i * 0.37).toFixed(2) + 's">' +
    '<circle cx="50" cy="48" r="37" fill="#BFE0FF" stroke="' + INK + '" stroke-width="2"/>' +
    '<path d="M17 66Q50 55 83 66L80 80H20Z" fill="#FFFFFF"/>' +
    '<g transform="translate(28 28) scale(0.44)"><path d="' + v.d + '" fill="#5B8FD6"/></g>' +
    h.nested(fb, '<g transform="translate(28 28) scale(0.44)"><path d="' + v.d + '" fill="#FFFFFF"/></g>') +
    '<g transform="translate(28 28) scale(0.44)"><path d="' + v.d + '" fill="none" stroke="#2D5FA8" stroke-width="2.2" stroke-linejoin="round"/></g>' +
    flakes +
    '<path d="M26 32Q31 19 45 14" fill="none" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round" opacity="0.85"/>' +
    "</g>" +
    '<path d="M22 78H78L84 95H16Z" fill="' + SUN + '" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M24 86H76" stroke="' + DAYL + '" stroke-width="3" stroke-linecap="round"/>';
  return wrap(size, "lk-snow", inner);
}

// ---------------------------------------------------------------- Gumball machines
function gumballs(v, p, i, size, h) {
  const id = uid(v, i, "g"), cols = [SUN, SKY, DAYL, MEADOW, BLOOM], fb = h.fillBox(v, p, 20, 0.6);
  let balls = "";
  for (let r = 0; r < 10; r++) for (let q = 0; q < 9; q++) {
    const x = r2(q * 11.5 + (r % 2 ? 6 : 0) + 2), y = r2(r * 10 + 5);
    balls += '<circle cx="' + x + '" cy="' + y + '" r="5.3" fill="' + cols[Math.floor(hash(v.id + r + "x" + q) * cols.length)] + '"/>';
  }
  const shapeT = 'transform="translate(20 20) scale(0.6)"';
  const inner =
    '<defs><clipPath id="' + id + '"><path d="' + v.d + '"/></clipPath></defs>' +
    '<g class="lk-bob" style="animation-delay:' + (-i * 0.29).toFixed(2) + 's">' +
    '<circle cx="50" cy="48" r="40" fill="#FFFFFF" stroke="' + INK + '" stroke-width="2"/>' +
    '<path d="M38 6H62V11H38Z" fill="' + SUN + '" stroke="' + INK + '" stroke-width="1.6"/>' +
    "<g " + shapeT + '><path d="' + v.d + '" fill="#FDF2F7"/></g>' +
    h.nested(fb, "<g " + shapeT + '><g clip-path="url(#' + id + ')"><g class="gb-balls">' + balls + "</g></g></g>") +
    "<g " + shapeT + '><path d="' + v.d + '" fill="none" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/></g>' +
    '<path d="M24 30Q28 18 40 13" fill="none" stroke="#D7E8FF" stroke-width="3" stroke-linecap="round"/>' +
    "</g>" +
    '<path d="M30 84H70L74 97H26Z" fill="' + SUN + '" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/>' +
    '<rect x="45" y="87" width="10" height="5" rx="1" fill="' + DAYL + '" stroke="' + INK + '" stroke-width="1.2"/>';
  return wrap(size, "lk-gum", inner);
}

// ---------------------------------------------------------------- Holographic cards
function holo(v, p, i, size, h) {
  const id = uid(v, i, "h"), fb = h.fillBox(v, p, 20, 0.6), shapeT = 'transform="translate(20 20) scale(0.6)"';
  const stops = [SUN, DAYL, MEADOW, SKY, BLOOM, SUN].map((c, k) => '<stop offset="' + (k / 5).toFixed(2) + '" stop-color="' + c + '"/>').join("");
  const inner =
    '<defs><clipPath id="' + id + 'c"><path d="' + v.d + '"/></clipPath>' +
    '<linearGradient id="' + id + 'g" gradientUnits="userSpaceOnUse" x1="-60" y1="-60" x2="60" y2="60" spreadMethod="reflect">' + stops + "</linearGradient></defs>" +
    '<rect x="15" y="3" width="70" height="94" rx="9" fill="#FFFFFF" stroke="' + INK + '" stroke-width="2"/>' +
    '<rect x="20" y="8" width="60" height="84" rx="5" fill="#F1EDFF"/>' +
    "<g " + shapeT + '><path d="' + v.d + '" fill="#D8D0F5"/></g>' +
    h.nested(fb, "<g " + shapeT + '><g clip-path="url(#' + id + 'c)"><g class="holo-tilt"><g class="holo-drift" style="animation-delay:' + (-i * 0.5).toFixed(1) + 's">' +
      '<rect x="-160" y="-160" width="420" height="420" fill="url(#' + id + 'g)"/></g></g>' +
      '<rect class="holo-sheen" x="-30" y="-60" width="18" height="240" fill="#FFFFFF" opacity="0.55" style="animation-delay:' + (-i * 0.7).toFixed(1) + 's"/></g></g>') +
    "<g " + shapeT + '><path d="' + v.d + '" fill="none" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/></g>' +
    '<circle cx="74" cy="15" r="3.4" fill="' + (p >= 1 ? DAYL : "#D8D0F5") + '" stroke="' + INK + '" stroke-width="1.2"/>';
  return wrap(size, "lk-holo", inner);
}

// ---------------------------------------------------------------- Pixel art
function pixels(v, p, i, size) {
  const s = shapeOf(v), order = s.cells.slice();
  if (v.dir === "down") order.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  else if (v.dir === "right") order.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  else order.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const lit = p >= 1 ? order.length : Math.round(p * order.length), on = new Set(order.slice(0, lit).map((c) => c[0] + "," + c[1]));
  const water = v.kind === "w", A = water ? SKY : SUN, B = water ? "#7DB4FF" : "#FF8F5E";
  let px = "";
  for (const [q, r] of s.cells) {
    const x = r2(q * s.c + 0.5), y = r2(r * s.c + 0.5), w = r2(s.c - 1), isOn = on.has(q + "," + r);
    const tw = isOn && hash(v.id + "t" + q + r) < 0.12 ? ' class="px-tw" style="animation-delay:' + (-hash(v.id + "d" + q + r) * 3).toFixed(1) + 's"' : "";
    px += '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + w + '" rx="1" fill="' + (isOn ? ((q + r) % 2 ? A : B) : "#D7EFE2") + '"' + tw + "/>";
  }
  return wrap(size, "lk-px", '<g class="px-art">' + px + "</g>");
}

// ---------------------------------------------------------------- Aquariums
function aquarium(v, p, i, size) {
  const id = uid(v, i, "a"), s = shapeOf(v), level = r2(s.y1 - (s.y1 - s.y0) * p - 2);
  let wave = "M-100 " + level;
  for (let k = 0; k < 12; k++) wave += "q12.5 -2.6 25 0t25 0";
  wave += "V140H-100Z";
  let bubbles = "";
  if (p > 0.05) for (let k = 0; k < 3; k++) {
    const x = r2(s.x0 + (s.x1 - s.x0) * (0.25 + 0.25 * k)), rise = Math.max(6, Math.round(s.y1 - level - 6));
    bubbles += '<circle class="aq-bub" cx="' + x + '" cy="' + r2(s.y1 - 3) + '" r="1.6" fill="#FFFFFF" style="--rise:-' + rise + "px;animation-delay:" + (-k * 0.9 - i * 0.3).toFixed(1) + 's"/>';
  }
  const fish = p >= 1
    ? [0, 1].map((k) => '<g class="aq-fish' + (k ? " b" : "") + '" style="--fx:' + Math.round((s.x1 - s.x0) * 0.25) + 'px"><path transform="translate(' + r2(s.cx - 6) + " " + r2(s.cy - 2 + k * 9) + ')" d="M0 3q5 -4.5 10 0q-5 4.5 -10 0z M10 3l4 -3v6z" fill="' + (k ? DAYL : SUN) + '"/></g>').join("")
    : "";
  const inner =
    '<defs><clipPath id="' + id + '"><path d="' + v.d + '"/></clipPath></defs>' +
    '<path d="' + v.d + '" fill="#E8F7FF"/>' +
    (p > 0 ? '<g clip-path="url(#' + id + ')"><g class="aq-slosh" style="animation-delay:' + (i * 0.05).toFixed(2) + 's"><g class="aq-tilt">' +
      '<g class="aq-wave"><path d="' + wave + '" fill="#4FB2FF"/></g>' +
      '<rect x="-100" y="' + r2(level + 6) + '" width="300" height="140" fill="#2F8FF5" opacity="0.45"/></g></g>' + bubbles + fish + "</g>" : "") +
    '<path d="' + v.d + '" fill="none" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/>';
  return wrap(size, "lk-aq", inner);
}

// ---------------------------------------------------------------- Topographic maps
function topo(v, p, i, size) {
  const s = shapeOf(v), n = 6, lit = p >= 1 ? n : Math.floor(p * n);
  const bands = v.kind === "w" ? ["#CFE7FF", "#A8D2FF", "#7DB9FF", "#55A0FF", "#3D8BFF", "#2970E0"] : ["#C9F0CF", "#8EDDA3", MEADOW, DAYL, "#FF9F43", SUN];
  const T = (k) => {
    const sc = 1 - k * 0.15;
    return 'transform="translate(' + r2(s.cx) + " " + r2(s.cy) + ") scale(" + r2(sc) + ") translate(" + r2(-s.cx) + " " + r2(-s.cy) + ')"';
  };
  let rings = "";
  for (let k = 0; k < n; k++) {
    const fill = k < lit ? bands[k] : "none";
    rings += '<g class="topo-ring" style="animation-delay:' + (k * 0.08).toFixed(2) + 's"><path ' + T(k) + ' d="' + v.d + '" fill="' + fill + '" stroke="#C98F0A" stroke-width="1.3" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></g>';
  }
  const inner =
    '<rect x="3" y="3" width="94" height="94" rx="12" fill="#FFF6D2" stroke="#E0A512" stroke-width="1.4"/>' +
    '<path d="M8 22Q30 14 52 22T96 20M6 74Q26 66 46 76T94 72" fill="none" stroke="#F0D27A" stroke-width="1.2"/>' +
    '<g transform="translate(13 9) scale(0.74)"><g class="topo-shade"><path d="' + v.d + '" fill="#E7C766" opacity="0.7"/></g>' + rings + "</g>" +
    '<path class="topo-trail" d="M18 88Q50 80 82 88" fill="none" stroke="' + INK + '" stroke-width="1.8" stroke-linecap="round" stroke-dasharray="0.1 4.5"/>' +
    '<circle cx="18" cy="88" r="2.6" fill="' + SUN + '"/><circle cx="82" cy="88" r="2.6" fill="' + SKY + '"/>';
  return wrap(size, "lk-topo", inner);
}

export const LOOKS = {
  snow: { svg: snow, done: "SNOWED IN" },
  gumballs: { svg: gumballs, done: "FULL" },
  holo: { svg: holo, done: "SHINY" },
  pixels: { svg: pixels, done: "CLEARED" },
  aquarium: { svg: aquarium, done: "STOCKED" },
  topo: { svg: topo, done: "MAPPED" },
};

export const LOOK_MENU = [
  { id: "snow", name: "Snow globes", note: "Snow settles over each scene. Shake for a blizzard.", glyph: "M12 3a7.5 7.5 0 1 0 .01 0z M6 21h12 M8 18l-1.5 3 M16 18l1.5 3 M10 9h.01 M14 12h.01" },
  { id: "gumballs", name: "Gumball machines", note: "Every mile drops in more color. Shake to rattle them.", glyph: "M12 3a7 7 0 1 0 .01 0z M8 16l-1.5 5h11L16 16 M9 9h.01 M14 8h.01 M12 12h.01" },
  { id: "holo", name: "Holographic cards", note: "Rainbow foil that slides as you tilt.", glyph: "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 15l8-8" },
  { id: "pixels", name: "Pixel art", note: "Pixels light up one by one. Shake for a glitch.", glyph: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z" },
  { id: "aquarium", name: "Aquariums", note: "Water rises, and fish move in when it's full.", glyph: "M3 6h18v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 11c3-2 6 2 9 0s6 2 9 0 M9 15l2-1.5v3z" },
  { id: "topo", name: "Topographic maps", note: "Contours color in from the valley floor up.", glyph: "M12 4c5 0 8 3 8 8s-3 8-8 8-8-3-8-8 3-8 8-8z M12 8c2.5 0 4 1.5 4 4s-1.5 4-4 4-4-1.5-4-4 1.5-4 4-4z" },
];
