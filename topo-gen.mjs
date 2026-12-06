// Makes topo.svg, the faint contour map behind every page: node topo-gen.mjs topo.svg
// Seamless contour tile: periodic field on a W x W torus, marching squares, segments chained into smooth paths.
import fs from "node:fs";
const W = 1080, N = 216, step = W / N, TAU = Math.PI * 2;
// Deterministic pseudo-random terms with integer frequencies keep the field periodic over the tile.
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const terms = [];
for (let i = 0; i < 22; i++) {
  const fx = Math.floor(rnd() * 5) - 2, fy = Math.floor(rnd() * 5) - 2;
  if (!fx && !fy) { i--; continue; }
  const k = Math.hypot(fx, fy);
  terms.push({ fx, fy, a: 1 / Math.pow(k, 1.7), p: rnd() * TAU });
}
const f = (x, y) => { let s = 0; for (const t of terms) s += t.a * Math.sin(TAU * (t.fx * x + t.fy * y) / W + t.p); return s; };
const g = []; let lo = Infinity, hi = -Infinity;
for (let j = 0; j <= N; j++) { g[j] = []; for (let i = 0; i <= N; i++) { const v = f(i * step, j * step); g[j][i] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); } }
const LEVELS = 20, segs = [];
for (let l = 1; l < LEVELS; l++) {
  const z = lo + (hi - lo) * l / LEVELS;
  const lerp = (a, b) => (z - a) / (b - a);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const a = g[j][i], b = g[j][i + 1], c = g[j + 1][i + 1], d = g[j + 1][i];
    const x = i * step, y = j * step, pts = [];
    if ((a > z) !== (b > z)) pts.push([x + step * lerp(a, b), y]);
    if ((b > z) !== (c > z)) pts.push([x + step, y + step * lerp(b, c)]);
    if ((d > z) !== (c > z)) pts.push([x + step * lerp(d, c), y + step]);
    if ((a > z) !== (d > z)) pts.push([x, y + step * lerp(a, d)]);
    if (pts.length === 2) segs.push([pts[0], pts[1]]);
    else if (pts.length === 4) { segs.push([pts[0], pts[1]]); segs.push([pts[2], pts[3]]); }
  }
}
// Chain segments that share endpoints.
const key = (p) => p[0].toFixed(2) + "," + p[1].toFixed(2);
const ends = new Map(); segs.forEach((s, idx) => { for (const p of s) { const k = key(p); (ends.get(k) || ends.set(k, []).get(k)).push(idx); } });
const used = new Uint8Array(segs.length), lines = [];
for (let s0 = 0; s0 < segs.length; s0++) {
  if (used[s0]) continue; used[s0] = 1; let line = [segs[s0][0], segs[s0][1]];
  for (const dir of [1, 0]) {
    for (;;) {
      const tip = dir ? line[line.length - 1] : line[0];
      const nxt = (ends.get(key(tip)) || []).find((k) => !used[k]); if (nxt === undefined) break;
      used[nxt] = 1; const [p, q] = segs[nxt]; const other = key(p) === key(tip) ? q : p;
      dir ? line.push(other) : line.unshift(other);
    }
  }
  lines.push(line);
}
// Light simplification, then quadratic smoothing through midpoints.
const simp = (pts) => { const out = [pts[0]]; for (let i = 1; i < pts.length - 1; i++) { const p = out[out.length - 1]; if (Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]) >= 8) out.push(pts[i]); } out.push(pts[pts.length - 1]); return out; };
const r = (n) => Math.round(n);
let d = "";
for (const raw of lines) {
  const p = simp(raw); let len = 0; for (let i = 1; i < raw.length; i++) len += Math.hypot(raw[i][0] - raw[i-1][0], raw[i][1] - raw[i-1][1]); if (p.length < 2 || (len < 60 && key(raw[0]) === key(raw[raw.length-1]))) continue;
  d += "M" + r(p[0][0]) + " " + r(p[0][1]);
  if (p.length === 2) { d += "L" + r(p[1][0]) + " " + r(p[1][1]); continue; }
  for (let i = 1; i < p.length - 1; i++) { const m = [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2]; d += "Q" + r(p[i][0]) + " " + r(p[i][1]) + " " + r(m[0]) + " " + r(m[1]); }
  d += "L" + r(p[p.length - 1][0]) + " " + r(p[p.length - 1][1]);
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${W}" viewBox="0 0 ${W} ${W}"><path d="${d}" fill="none" stroke="#000" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>\n`;
fs.writeFileSync(process.argv[2], svg);
console.log(lines.length, "lines", svg.length, "bytes");
