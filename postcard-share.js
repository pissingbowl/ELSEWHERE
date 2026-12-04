// Turns a postcard into a picture people can keep. It draws a 1080 x 1350 PNG on a canvas in the brand look
// (Daylight ground with topographic lines, a white card with the vessel, the day stamp and the words),
// then shows it in a sheet with Share (the phone's share sheet, which has Save Image) and Download.
import { TAGLINE } from "./config.js";

const W = 1080, H = 1350;
const INK = "#14162B", DAYLIGHT = "#FFD23F", SUNRISE = "#FF5A1F", SUNRISE_INK = "#C2410C", SKY = "#3D8BFF", BODY = "#454960";
const UNB = "Unbounded, 'Arial Black', sans-serif", SANS = "'DM Sans', -apple-system, system-ui, sans-serif";

// Topographic lines drawn on the spot: a smooth height field with a few peaks, traced into contour lines with
// marching squares, so the lines never cross and no image has to load.
const SEGS = { 1: ["lb"], 2: ["br"], 3: ["lr"], 4: ["tr"], 5: ["tl", "br"], 6: ["tb"], 7: ["tl"], 8: ["tl"], 9: ["tb"], 10: ["tr", "lb"], 11: ["tr"], 12: ["lr"], 13: ["br"], 14: ["lb"] };
function contours(ctx, w, h) {
  const peaks = [[0.78, 0.2, 0.16, 1.6], [0.2, 0.13, 0.12, 1.1], [0.55, 0.72, 0.18, -1.2], [0.92, 0.86, 0.1, 0.9], [0.16, 0.6, 0.14, 0.8]];
  const height = (x, y) => {
    const u = x / w, v = y / h;
    let s = 0.35 * Math.sin(u * 7.1 + v * 3.3) + 0.25 * Math.sin(v * 9.4 - u * 4.2) + 0.15 * Math.sin((u + v) * 13);
    for (const [cx, cy, r, a] of peaks) s += a * Math.exp(-((u - cx) * (u - cx) + (v - cy) * (v - cy)) / (2 * r * r));
    return s;
  };
  const step = 14, cols = Math.ceil(w / step) + 1, rows = Math.ceil(h / step) + 1, g = [];
  let lo = Infinity, hi = -Infinity;
  for (let j = 0; j < rows; j++) { g.push([]); for (let i = 0; i < cols; i++) { const z = height(i * step, j * step); g[j].push(z); lo = Math.min(lo, z); hi = Math.max(hi, z); } }
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const n = 24;
  for (let k = 1; k < n; k++) {
    const L = lo + ((hi - lo) * k) / n;
    ctx.beginPath();
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
      const a = g[j][i], b = g[j][i + 1], c = g[j + 1][i + 1], d = g[j + 1][i];
      const idx = (a > L ? 8 : 0) | (b > L ? 4 : 0) | (c > L ? 2 : 0) | (d > L ? 1 : 0);
      const segs = SEGS[idx];
      if (!segs) continue;
      const x0 = i * step, y0 = j * step;
      const pt = (e) => e === "t" ? [x0 + (step * (L - a)) / (b - a), y0]
        : e === "r" ? [x0 + step, y0 + (step * (L - b)) / (c - b)]
        : e === "b" ? [x0 + (step * (L - d)) / (c - d), y0 + step]
        : [x0, y0 + (step * (L - a)) / (d - a)];
      for (const sgm of segs) { const p1 = pt(sgm[0]), p2 = pt(sgm[1]); ctx.moveTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); }
    }
    ctx.lineWidth = k % 5 === 0 ? 3.4 : 2;
    ctx.strokeStyle = k % 5 === 0 ? "#D69A0B" : "#E0A512";
    ctx.stroke();
  }
}

function rounded(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, maxW) {
  const lines = [];
  let line = "";
  for (const word of String(text).split(" ")) {
    const next = line ? line + " " + word : word;
    if (line && ctx.measureText(next).width > maxW) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  return lines;
}

// The brand mark: a dotted trail between an orange dot and a blue dot, scaled from its 240 x 70 drawing.
function mark(ctx, x, y, s, trail) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.setLineDash([0.5, 16]);
  ctx.lineCap = "round";
  ctx.lineWidth = 7;
  ctx.strokeStyle = trail;
  ctx.beginPath();
  ctx.moveTo(18, 22);
  ctx.bezierCurveTo(78, 66, 162, 66, 222, 22);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = SUNRISE;
  ctx.beginPath(); ctx.arc(18, 22, 17, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = SKY;
  ctx.beginPath(); ctx.arc(222, 22, 17, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export async function drawPostcard(p, withTopo = true) {
  try {
    await Promise.all([
      document.fonts.load("800 64px Unbounded"),
      document.fonts.load("500 36px 'DM Sans'"),
      document.fonts.load("800 28px 'DM Sans'"),
    ]);
  } catch (err) { /* the fallbacks in the font lists still draw */ }
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");

  // Daylight ground, the topographic lines, and a wash that fades them out toward the bottom.
  ctx.fillStyle = DAYLIGHT;
  ctx.fillRect(0, 0, W, H);
  if (withTopo) {
    contours(ctx, W, H);
    const fade = ctx.createLinearGradient(0, 0, 0, H);
    fade.addColorStop(0, "rgba(255,210,63,0)");
    fade.addColorStop(0.5, "rgba(255,210,63,0.4)");
    fade.addColorStop(1, "rgba(255,210,63,0.92)");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, W, H);
  }

  // The card, with a solid Ink shadow, an Ink border and an Ink header band.
  const cx = 84, cy = 110, cw = 900, ch = 980, pad = 52;
  ctx.fillStyle = INK;
  rounded(ctx, cx + 18, cy + 18, cw, ch, 50); ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  rounded(ctx, cx, cy, cw, ch, 50); ctx.fill();
  ctx.save();
  rounded(ctx, cx, cy, cw, ch, 50); ctx.clip();
  ctx.fillStyle = INK;
  ctx.fillRect(cx, cy, cw, 108);
  ctx.restore();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  rounded(ctx, cx, cy, cw, ch, 50); ctx.stroke();

  ctx.textBaseline = "middle";
  ctx.fillStyle = DAYLIGHT;
  ctx.font = "800 30px " + SANS;
  ctx.fillText("POSTCARD", cx + pad, cy + 56);
  ctx.textAlign = "right";
  ctx.fillText(p.kind, cx + cw - pad, cy + 56);
  ctx.textAlign = "left";

  // The vessel itself, drawn from the same 100 x 100 shape the app uses.
  if (p.d) {
    ctx.save();
    ctx.translate(cx + pad - 6, cy + 142);
    ctx.scale(2.8, 2.8);
    ctx.fillStyle = p.water ? SKY : SUNRISE;
    ctx.fill(new Path2D(p.d));
    ctx.restore();
  }

  // The day stamp, tilted like it was pressed on by hand.
  ctx.save();
  ctx.translate(cx + cw - 180, cy + 272);
  ctx.rotate(-0.21);
  ctx.beginPath(); ctx.arc(0, 0, 108, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(255,255,255,0.92)"; ctx.fill();
  ctx.lineWidth = 11; ctx.strokeStyle = SUNRISE; ctx.stroke();
  ctx.beginPath(); ctx.arc(0, 0, 88, 0, Math.PI * 2);
  ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = SUNRISE_INK;
  ctx.textAlign = "center";
  ctx.font = "800 26px " + SANS;
  ctx.fillText("DAY", 0, -36);
  ctx.font = "800 " + (String(p.day).length > 2 ? 58 : 72) + "px " + UNB;
  ctx.fillText(String(p.day), 0, 20);
  ctx.restore();
  ctx.textAlign = "left";

  // The words: the title as large as fits in three lines, then the postcard text in the space left.
  ctx.textBaseline = "alphabetic";
  const maxW = cw - pad * 2, bottom = cy + ch - (p.names ? 140 : 64);
  let y = cy + 456, size = 66, lines;
  for (;;) {
    ctx.font = "800 " + size + "px " + UNB;
    lines = wrap(ctx, p.title, maxW);
    if (lines.length <= 3 || size <= 44) break;
    size -= 4;
  }
  ctx.fillStyle = INK;
  for (const l of lines.slice(0, 4)) { y += size * 1.1; ctx.fillText(l, cx + pad, y); }

  if (p.text) {
    y += 26;
    let ts = 36, tl, lh;
    for (;;) {
      ctx.font = "500 " + ts + "px " + SANS;
      lh = ts * 1.38;
      tl = wrap(ctx, p.text, maxW);
      if (y + tl.length * lh <= bottom || ts <= 28) break;
      ts -= 2;
    }
    const fit = Math.max(1, Math.floor((bottom - y) / lh));
    if (tl.length > fit) {
      tl = tl.slice(0, fit);
      let last = tl[fit - 1];
      while (last.length && ctx.measureText(last + "…").width > maxW) last = last.slice(0, -1);
      tl[fit - 1] = last.replace(/[ ,;:]+$/, "") + "…";
    }
    ctx.fillStyle = BODY;
    for (const l of tl) { y += lh; ctx.fillText(l, cx + pad, y); }
  }

  // Who walked it: both trail names with the brand's two dots.
  if (p.names) {
    const ny = cy + ch - 56;
    ctx.fillStyle = "#E3E6EC";
    ctx.fillRect(cx + pad, ny - 50, maxW, 3);
    ctx.fillStyle = SUNRISE;
    ctx.beginPath(); ctx.arc(cx + pad + 12, ny, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = INK;
    ctx.font = "800 28px " + SANS;
    ctx.textBaseline = "middle";
    ctx.fillText(p.names[0].toUpperCase(), cx + pad + 36, ny);
    const w1 = ctx.measureText(p.names[0].toUpperCase()).width;
    const bx = cx + pad + 36 + w1 + 30;
    ctx.fillStyle = SKY;
    ctx.beginPath(); ctx.arc(bx + 12, ny, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = INK;
    ctx.fillText(p.names[1].toUpperCase(), bx + 36, ny);
    ctx.textBaseline = "alphabetic";
  }

  // The brand under the card.
  ctx.font = "800 64px " + UNB;
  const word = "elsewhere", ww = ctx.measureText(word).width, mw = 240 * 0.62, gap = 22;
  const left = (W - (mw + gap + ww)) / 2, by = 1186;
  mark(ctx, left, by - 22, 0.62, INK);
  ctx.fillStyle = INK;
  ctx.textBaseline = "middle";
  ctx.fillText(word, left + mw + gap, by + 2);
  ctx.font = "700 30px " + SANS;
  ctx.textAlign = "center";
  ctx.fillText(TAGLINE, W / 2, by + 78);
  return canvas;
}

const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text) n.textContent = text;
  return n;
}

// Shows the finished picture in a sheet. Share opens the phone's share sheet (where Save Image lives on an iPhone);
// Download saves the file on a computer. Pressing and holding the picture also works on a phone.
export async function openPostcardShare(p, done) {
  let canvas = await drawPostcard(p), url;
  try { url = canvas.toDataURL("image/png"); } catch (err) { canvas = await drawPostcard(p, false); url = canvas.toDataURL("image/png"); }
  const blob = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
  const name = "elsewhere-" + String(p.title).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) + ".png";
  const file = blob ? new File([blob], name, { type: "image/png" }) : null;
  let canShare = false;
  try { canShare = !!(file && navigator.canShare && navigator.canShare({ files: [file] })); } catch (err) { canShare = false; }
  const ios = isIOS();

  const root = el("div", "pcs");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Save or share this postcard");
  const scrim = el("div", "pcs-scrim");
  const sheet = el("div", "pcs-sheet");
  const img = el("img", "pcs-img");
  img.src = url;
  img.alt = "Postcard: " + p.title;
  const hint = el("p", "pcs-hint", canShare && ios ? "Tap Share, then Save Image to keep it in your Photos." : ios ? "Press and hold the picture to save it to your Photos." : "Save it, send it, keep it forever.");
  const actions = el("div", "pcs-actions");
  if (canShare) {
    const share = el("button", "btn primary", "Share");
    share.type = "button";
    share.addEventListener("click", async () => {
      try { await navigator.share({ files: [file], title: p.title }); } catch (err) { /* closing the share sheet is fine */ }
    });
    actions.append(share);
  }
  if (!ios || !canShare) {
    const dl = el("a", "btn" + (canShare ? "" : " primary"), "Download");
    dl.href = url;
    dl.download = name;
    actions.append(dl);
  }
  const close = el("button", "btn pcs-done", "Done");
  close.type = "button";
  sheet.append(img, hint, actions, close);
  root.append(scrim, sheet);

  const prevFocus = document.activeElement;
  const shut = () => {
    document.removeEventListener("keydown", onKey);
    root.remove();
    if (prevFocus && prevFocus.focus) prevFocus.focus();
    if (done) done();
  };
  const onKey = (e) => { if (e.key === "Escape") shut(); };
  scrim.addEventListener("click", shut);
  close.addEventListener("click", shut);
  document.addEventListener("keydown", onKey);
  document.body.append(root);
  (actions.firstChild || close).focus();
}
