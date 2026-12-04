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

// A fill window in outer coordinates for a shape drawn at translate(ox oy) scale(s).
function box(v, p, ox, oy, s) {
  const lo = s * v.b[0], hi = s * v.b[1];
  if (v.dir === "right") { const w = r2((hi - lo) * p); return { x: r2(ox + lo), y: 0, w, h: 100, vb: r2(ox + lo) + " 0 " + w + " 100" }; }
  const hh = r2((hi - lo) * p), y = v.dir === "up" ? r2(oy + hi - hh) : r2(oy + lo);
  return { x: 0, y, w: 100, h: hh, vb: "0 " + y + " 100 " + hh };
}
const at = (ox, oy, s) => 'transform="translate(' + r2(ox) + " " + r2(oy) + ") scale(" + s + ')"';
const spark = (x, y, r, fill, delay) =>
  '<path class="or-spark" style="animation-delay:' + delay + 's" d="M' + x + " " + r2(y - r) + "L" + r2(x + r * 0.25) + " " + r2(y - r * 0.25) + "L" + r2(x + r) + " " + y + "L" + r2(x + r * 0.25) + " " + r2(y + r * 0.25) + "L" + x + " " + r2(y + r) + "L" + r2(x - r * 0.25) + " " + r2(y + r * 0.25) + "L" + r2(x - r) + " " + y + "L" + r2(x - r * 0.25) + " " + r2(y - r * 0.25) + 'Z" fill="' + fill + '"/>';

// ---------------------------------------------------------------- Ornaments
function ornaments(v, p, i, size, h) {
  const col = [SUN, SKY, MEADOW, BLOOM][i % 4], T = at(27, 34, 0.46);
  const inner =
    '<g class="lk-swing" style="animation-delay:' + (-i * 0.41).toFixed(2) + 's">' +
    '<path d="M50 0V14" stroke="' + INK + '" stroke-width="1.4"/>' +
    '<circle cx="50" cy="13" r="2.6" fill="none" stroke="' + INK + '" stroke-width="1.4"/>' +
    (p >= 1 ? '<circle class="lk-glow" cx="50" cy="58" r="42" fill="' + col + '"/>' : "") +
    '<circle cx="50" cy="58" r="34" fill="#FFFFFF" stroke="' + INK + '" stroke-width="2"/>' +
    '<path d="M17 50Q50 60 83 50M17 67Q50 77 83 67" fill="none" stroke="' + col + '" stroke-width="2.6" opacity="0.35"/>' +
    "<g " + T + '><path d="' + v.d + '" fill="#E6E8F2"/></g>' +
    h.nested(box(v, p, 27, 34, 0.46), "<g " + T + '><path d="' + v.d + '" fill="' + col + '"/></g>') +
    "<g " + T + '><path d="' + v.d + '" fill="none" stroke="' + INK + '" stroke-width="2.4" stroke-linejoin="round"/></g>' +
    '<rect x="43" y="16" width="14" height="9" rx="2" fill="' + DAYL + '" stroke="' + INK + '" stroke-width="1.6"/>' +
    '<path d="M29 46Q32 35 43 31" fill="none" stroke="#FFFFFF" stroke-width="3.4" stroke-linecap="round" opacity="0.9"/>' +
    (p > 0 ? spark(20, 34, 5, DAYL, (-i * 0.3).toFixed(1)) + spark(83, 44, 4, col, (-i * 0.3 - 0.8).toFixed(1)) + spark(78, 90, 3.5, DAYL, (-i * 0.3 - 1.6).toFixed(1)) : "") +
    "</g>";
  return wrap(size, "lk-orn", inner);
}

// ---------------------------------------------------------------- Lava lamps
function lava(v, p, i, size, h) {
  const id = uid(v, i, "l"), s = shapeOf(v), n = p >= 1 ? 5 : p > 0 ? Math.max(1, Math.round(p * 5)) : 0;
  let blobs = "";
  for (let k = 0; k < n; k++) {
    const x = r2(s.x0 + (s.x1 - s.x0) * (0.2 + 0.6 * hash(v.id + "lx" + k))), r = r2(3.5 + hash(v.id + "lr" + k) * 3.5);
    const rise = -Math.round((s.y1 - s.y0) * (0.45 + 0.4 * hash(v.id + "lh" + k)));
    const dur = (6 + hash(v.id + "ld" + k) * 5).toFixed(1), del = (-hash(v.id + "le" + k) * 9).toFixed(1);
    blobs += '<circle class="lv-blob" cx="' + x + '" cy="' + r2(s.y1 - r - 2) + '" r="' + r + '" fill="' + (k % 2 ? DAYL : "#FF8A4C") + '" style="--rise:' + rise + "px;--bx:" + Math.round((hash(v.id + "lb" + k) - 0.5) * 20) + "px;animation-duration:" + dur + "s;animation-delay:" + del + 's"/>';
  }
  const inner =
    '<defs><clipPath id="' + id + '"><path d="' + v.d + '"/></clipPath></defs>' +
    (p >= 1 ? '<ellipse class="lk-glow" cx="' + r2(s.cx) + '" cy="' + r2(s.cy) + '" rx="' + r2((s.x1 - s.x0) * 0.62) + '" ry="' + r2((s.y1 - s.y0) * 0.62) + '" fill="' + DAYL + '"/>' : "") +
    '<path d="' + v.d + '" fill="#FFE1EE"/>' +
    '<g clip-path="url(#' + id + ')">' + h.nested(box(v, p, 0, 0, 1), '<path d="' + v.d + '" fill="#FFB27A"/>') + '<g class="lv-tilt">' + blobs + "</g></g>" +
    '<path d="' + v.d + '" fill="none" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/>';
  return wrap(size, "lk-lava", inner);
}

// ---------------------------------------------------------------- Kites
function kites(v, p, i, size, h) {
  const id = uid(v, i, "k"), col = [SUN, BLOOM, MEADOW, SKY][i % 4], y = r2(50 - 44 * p), T = at(29, y, 0.42), cy = r2(y + 21);
  let bows = "";
  for (let k = 0; k < 3; k++) {
    const by = r2(y + 47 + k * 8);
    bows += '<path d="M47 ' + by + "L53 " + r2(by - 3) + "L53 " + r2(by + 3) + 'Z" fill="' + [DAYL, col, SKY][k] + '" stroke="' + INK + '" stroke-width="0.8"/>';
  }
  const inner =
    '<defs><clipPath id="' + id + '"><rect x="3" y="3" width="94" height="94" rx="12"/></clipPath></defs>' +
    '<g clip-path="url(#' + id + ')"><rect x="3" y="3" width="94" height="94" fill="#D8EEFF"/>' +
    '<g class="kt-cloud" style="animation-delay:' + (-i * 1.7).toFixed(1) + 's"><path d="M0 26a5 5 0 0 1 9-3a6 6 0 0 1 11 2a4 4 0 0 1 0 8H2a4 4 0 0 1-2-7z" fill="#FFFFFF"/></g>' +
    '<g class="kt-cloud b" style="animation-delay:' + (-i * 1.7 - 6).toFixed(1) + 's"><path d="M0 64a4 4 0 0 1 7-2a5 5 0 0 1 9 2a3 3 0 0 1 0 6H2a3 3 0 0 1-2-6z" fill="#FFFFFF"/></g>' +
    '<path d="M3 86Q30 76 58 86T97 84V97H3Z" fill="#9FE3B4"/></g>' +
    '<rect x="3" y="3" width="94" height="94" rx="12" fill="none" stroke="' + INK + '" stroke-width="1.6"/>' +
    '<path d="M14 90Q30 ' + r2(y + 70) + " 50 " + r2(y + 42) + '" fill="none" stroke="' + INK + '" stroke-width="0.9" opacity="0.7"/>' +
    '<circle cx="14" cy="90" r="2.4" fill="' + INK + '"/>' +
    '<g class="kt-tilt" style="transform-origin:50px ' + cy + 'px"><g class="kt-fly" style="transform-origin:50px ' + cy + "px;animation-delay:" + (-i * 0.53).toFixed(2) + 's">' +
    '<g class="kt-tail" style="animation-delay:' + (-i * 0.2).toFixed(1) + 's"><path d="M50 ' + r2(y + 42) + "q4 6 0 12t0 12t0 10" + '" fill="none" stroke="' + INK + '" stroke-width="0.9"/>' + bows + "</g>" +
    "<g " + T + '><path d="' + v.d + '" fill="#FFFFFF"/></g>' +
    h.nested(box(v, p, 29, y, 0.42), "<g " + T + '><path d="' + v.d + '" fill="' + col + '"/></g>') +
    "<g " + T + '><path d="' + v.d + '" fill="none" stroke="' + INK + '" stroke-width="2.6" stroke-linejoin="round"/></g>' +
    "</g></g>";
  return wrap(size, "lk-kite", inner);
}

// ---------------------------------------------------------------- Paper boats
function boats(v, p, i, size, h) {
  const id = uid(v, i, "b"), L = r2(90 - 36 * p), T = at(31, L - 44, 0.38), col = [SUN, BLOOM, DAYL, MEADOW][i % 4];
  let wave = "M-100 " + L;
  for (let k = 0; k < 12; k++) wave += "q12.5 -2.4 25 0t25 0";
  wave += "V140H-100Z";
  const drops = [-8, 6, 12].map((dx, k) => '<circle class="bt-drop" cx="' + (44 + k * 6) + '" cy="' + r2(L - 2) + '" r="1.4" fill="#5DB8FF" style="--dx:' + dx + 'px"/>').join("");
  const inner =
    '<defs><clipPath id="' + id + '"><rect x="3" y="3" width="94" height="94" rx="12"/></clipPath></defs>' +
    '<g clip-path="url(#' + id + ')"><rect x="3" y="3" width="94" height="94" fill="#F1FCFC"/>' +
    '<g class="bt-tilt" style="transform-origin:50px ' + L + 'px"><g class="bt-rock" style="transform-origin:50px ' + L + "px;animation-delay:" + (-i * 0.47).toFixed(2) + 's">' +
    "<g " + T + '><path d="' + v.d + '" fill="#FFFFFF"/></g>' +
    h.nested(box(v, p, 31, L - 44, 0.38), "<g " + T + '><path d="' + v.d + '" fill="' + col + '"/></g>') +
    "<g " + T + '><path d="' + v.d + '" fill="none" stroke="' + INK + '" stroke-width="2.6" stroke-linejoin="round"/></g>' +
    '<path d="M24 ' + r2(L - 6) + "H76L67 " + r2(L + 4) + "H33Z" + '" fill="#FFFFFF" stroke="' + INK + '" stroke-width="1.6" stroke-linejoin="round"/>' +
    '<path d="M50 ' + r2(L - 6) + "L44 " + r2(L + 4) + "M50 " + r2(L - 6) + "L56 " + r2(L + 4) + '" stroke="' + INK + '" stroke-width="0.8" opacity="0.5"/>' +
    "</g></g>" + drops +
    '<g class="bt-wave"><path d="' + wave + '" fill="#5DB8FF" opacity="0.92"/></g>' +
    '<rect x="3" y="' + r2(L + 7) + '" width="94" height="100" fill="#3D8BFF" opacity="0.35"/></g>' +
    '<rect x="3" y="3" width="94" height="94" rx="12" fill="none" stroke="' + INK + '" stroke-width="1.6"/>';
  return wrap(size, "lk-boat", inner);
}

// ---------------------------------------------------------------- Gardens
function garden(v, p, i, size, h) {
  const id = uid(v, i, "d"), s = shapeOf(v), T = at(19, 4, 0.62), greens = [MEADOW, "#4FD99A", "#0F9A57", "#7FE0A0"];
  let leaves = "", flowers = "", petals = "";
  for (let r = 0; r < 11; r++) for (let q = 0; q < 11; q++) {
    const x = r2(q * 10 + (r % 2 ? 5 : 0)), y = r2(r * 10 + 2);
    leaves += '<circle cx="' + x + '" cy="' + y + '" r="7.2" fill="' + greens[Math.floor(hash(v.id + "g" + r + "x" + q) * 4)] + '"/>';
  }
  for (let k = 0; k < 7; k++) {
    const x = r2(s.x0 + (s.x1 - s.x0) * hash(v.id + "fx" + k)), y = r2(s.y0 + (s.y1 - s.y0) * hash(v.id + "fy" + k)), c = [BLOOM, DAYL, "#FFFFFF"][k % 3];
    flowers += '<g class="gd-flower" style="animation-delay:' + (-k * 0.4 - i * 0.2).toFixed(1) + 's"><circle cx="' + x + '" cy="' + y + '" r="4.6" fill="' + c + '"/><circle cx="' + x + '" cy="' + y + '" r="1.8" fill="' + (c === DAYL ? SUN : DAYL) + '"/></g>';
  }
  for (let k = 0; k < 4; k++) petals += '<circle class="gd-petal" cx="' + (34 + k * 10) + '" cy="' + (30 + (k % 2) * 12) + '" r="2" fill="' + BLOOM + '" style="--dx:' + ((k % 2 ? 1 : -1) * (6 + k * 2)) + 'px"/>';
  const inner =
    '<defs><clipPath id="' + id + '"><path d="' + v.d + '"/></clipPath></defs>' +
    '<rect x="48.5" y="60" width="3" height="12" fill="#8A5A2B"/>' +
    '<g class="gd-sway">' +
    "<g " + T + '><path d="' + v.d + '" fill="#EAF7EA" stroke="#7FCB8F" stroke-width="1.6" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/></g>' +
    h.nested(box(v, p, 19, 4, 0.62), "<g " + T + '><g clip-path="url(#' + id + ')"><g class="gd-leaves">' + leaves + "</g>" + (p > 0.3 ? flowers : "") + "</g></g>") +
    "</g>" + petals +
    '<path d="M32 74H68L64 96H36Z" fill="' + SUN + '" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/>' +
    '<path d="M29 69H71V75H29Z" fill="' + DAYL + '" stroke="' + INK + '" stroke-width="2" stroke-linejoin="round"/>';
  return wrap(size, "lk-garden", inner);
}

// ---------------------------------------------------------------- Hourglasses
function hourglass(v, p, i, size, h) {
  const id = uid(v, i, "o"), U = "M24 10H76C76 30 58 38 53 48H47C42 38 24 30 24 10Z", L = "M47 52H53C58 62 76 70 76 90H24C24 70 42 62 47 52Z";
  const sand = v.kind === "w" ? SKY : "#F2B53A", top = r2(12 + 36 * p), T = at(32, 54, 0.34);
  const puffs = [-10, -3, 5, 11].map((dx, k) => '<circle class="hg-puff" cx="' + (44 + k * 4) + '" cy="84" r="2" fill="#F2B53A" style="--dx:' + dx + 'px"/>').join("");
  const inner =
    '<defs><clipPath id="' + id + 'u"><path d="' + U + '"/></clipPath><clipPath id="' + id + 'l"><path d="' + L + '"/></clipPath></defs>' +
    '<path d="M18 10V90M82 10V90" stroke="' + INK + '" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="' + U + '" fill="#F3FAFF"/><path d="' + L + '" fill="#F3FAFF"/><rect x="47" y="47" width="6" height="6" fill="#F3FAFF"/>' +
    (p < 1 ? '<g clip-path="url(#' + id + 'u)"><rect x="0" y="' + top + '" width="100" height="60" fill="' + DAYL + '"/></g>' : "") +
    '<g clip-path="url(#' + id + 'l)">' + "<g " + T + '><path d="' + v.d + '" fill="#F3E6C8"/></g>' +
    h.nested(box(v, p, 32, 54, 0.34), "<g " + T + '><path d="' + v.d + '" fill="' + sand + '"/></g>') + "</g>" +
    (p > 0 && p < 1 ? '<path class="hg-stream" d="M50 47V86" stroke="#F2B53A" stroke-width="1.8" stroke-dasharray="2 3" stroke-linecap="round"/>' : "") +
    '<path d="' + U + '" fill="none" stroke="' + INK + '" stroke-width="1.6"/><path d="' + L + '" fill="none" stroke="' + INK + '" stroke-width="1.6"/>' +
    '<path d="M30 16Q32 26 40 32" fill="none" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>' +
    '<rect x="12" y="4" width="76" height="7" rx="2" fill="' + SUN + '" stroke="' + INK + '" stroke-width="1.6"/>' +
    '<rect x="12" y="89" width="76" height="7" rx="2" fill="' + SUN + '" stroke="' + INK + '" stroke-width="1.6"/>' + puffs;
  return wrap(size, "lk-hg", inner);
}

export const LOOKS = {
  snow: { svg: snow, done: "SNOWED IN" },
  gumballs: { svg: gumballs, done: "FULL" },
  holo: { svg: holo, done: "SHINY" },
  pixels: { svg: pixels, done: "CLEARED" },
  aquarium: { svg: aquarium, done: "STOCKED" },
  topo: { svg: topo, done: "MAPPED" },
  ornaments: { svg: ornaments, done: "LIT" },
  lava: { svg: lava, done: "GLOWING" },
  kites: { svg: kites, done: "SOARING" },
  boats: { svg: boats, done: "AFLOAT" },
  garden: { svg: garden, done: "IN BLOOM" },
  hourglass: { svg: hourglass, done: "POURED" },
};

export const LOOK_MENU = [
  { id: "snow", name: "Snow globes", note: "Snow settles over each scene. Shake for a blizzard.", glyph: "M12 3a7.5 7.5 0 1 0 .01 0z M6 21h12 M8 18l-1.5 3 M16 18l1.5 3 M10 9h.01 M14 12h.01" },
  { id: "ornaments", name: "Ornaments", note: "Glass baubles light up and swing. Shake to set them spinning.", glyph: "M12 7a7 7 0 1 0 .01 0z M10 3h4v4h-4z M5.5 13.5h13" },
  { id: "gumballs", name: "Gumball machines", note: "Every mile drops in more color. Shake to rattle them.", glyph: "M12 3a7 7 0 1 0 .01 0z M8 16l-1.5 5h11L16 16 M9 9h.01 M14 8h.01 M12 12h.01" },
  { id: "holo", name: "Holographic cards", note: "Rainbow foil that slides as you tilt.", glyph: "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 15l8-8" },
  { id: "pixels", name: "Pixel art", note: "Pixels light up one by one. Shake for a glitch.", glyph: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z" },
  { id: "aquarium", name: "Aquariums", note: "Water rises, and fish move in when it's full.", glyph: "M3 6h18v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 11c3-2 6 2 9 0s6 2 9 0 M9 15l2-1.5v3z" },
  { id: "topo", name: "Topographic maps", note: "Contours color in from the valley floor up.", glyph: "M12 4c5 0 8 3 8 8s-3 8-8 8-8-3-8-8 3-8 8-8z M12 8c2.5 0 4 1.5 4 4s-1.5 4-4 4-4-1.5-4-4 1.5-4 4-4z" },
  { id: "lava", name: "Lava lamps", note: "Wax gathers and climbs. Shake to break it apart.", glyph: "M9 3h6l3 14H6z M8 21h8 M8 17l-1 4 M16 17l1 4 M11 9h.01 M13 13h.01" },
  { id: "kites", name: "Kites", note: "Each kite climbs higher as the miles add up.", glyph: "M12 3l6 7-6 7-6-7z M12 17q2 2 0 4" },
  { id: "boats", name: "Paper boats", note: "Boats ride up on rising water and rock with the tilt.", glyph: "M3 15h18l-3 4H6z M12 4v11 M12 5l5 8h-5" },
  { id: "garden", name: "Gardens", note: "Topiaries leaf out and flower. Shake to drop petals.", glyph: "M12 21v-7 M12 14c-4 0-6-3-6-6 3 0 6 2 6 6z M12 14c4 0 6-3 6-6-3 0-6 2-6 6z M8 21h8" },
  { id: "hourglass", name: "Hourglasses", note: "Sand pours down and piles into the shape.", glyph: "M6 3h12 M6 21h12 M7 3c0 5 5 6 5 9s-5 4-5 9 M17 3c0 5-5 6-5 9s5 4 5 9" },
];
