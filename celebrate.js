// Postcard celebration. When postcards arrive, the vessel shakes, the screen darkens behind a turning sunburst,
// each postcard flips in with confetti, gets stamped with the day hard enough to jolt the screen, and then flies
// into the Journal tab leaving a dotted trail. Tapping a postcard opens it; tapping anywhere else hurries it along.
// Celebrations queue, so two arriving close together play one after the other.

const BOUNCE = "cubic-bezier(.3,1.6,.5,1)";
const COLOURS = ["#FF5A1F", "#FFD23F", "#3D8BFF", "#19B36B", "#FF7AB6"];
const STACK = [{ x: -18, y: 26, r: -8 }, { x: 0, y: 8, r: 4 }, { x: 18, y: -10, r: -2 }];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let queue = Promise.resolve();

// cards: [{ id, title, kind, day, art, tile }], hooks: { target(), arrive(id), open(id), done(count, lastId) }
export function celebrate(cards, hooks) {
  queue = queue.then(() => run(cards, hooks)).catch(() => hooks.done(cards.length, cards[cards.length - 1].id));
  return queue;
}

function node(tag, cls, parent) { const el = document.createElement(tag); if (cls) el.className = cls; if (parent) parent.appendChild(el); return el; }
function centre(el) { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
function inView(el) { const r = el.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; }
function fade(el, to, ms) { return el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: to }], { duration: ms, fill: "forwards" }).finished; }

async function run(cards, hooks) {
  let root = null;
  try { await play(cards, hooks, (r) => { root = r; }); } finally { root?.remove(); }
}

async function play(cards, hooks, keep) {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shown = cards.slice(-3);
  const lastId = cards[cards.length - 1].id;

  // The build-up: any vessel that just filled and is on screen gives a little shake first.
  if (!reduced) {
    const tiles = shown.map((c) => c.tile && document.querySelector(c.tile)).filter((t) => t && inView(t));
    await Promise.all(tiles.map((t, i) => wait(i * 120).then(() => t.animate(
      [{ transform: "scale(1) rotate(0)" }, { transform: "scale(1.14) rotate(-4deg)" }, { transform: "scale(1.14) rotate(4deg)" }, { transform: "scale(1) rotate(0)" }],
      { duration: 420, easing: BOUNCE }).finished)));
  }

  const root = node("div", "cele", document.body);
  keep(root);
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", cards.length > 1 ? `${cards.length} new postcards` : "New postcard");
  const dim = node("div", "cele-dim", root);
  const rays = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  rays.setAttribute("class", "cele-rays"); rays.setAttribute("viewBox", "-380 -380 760 760"); rays.setAttribute("aria-hidden", "true");
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2, b = a + Math.PI / 16;
    const p = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    p.setAttribute("points", `0,0 ${Math.cos(a) * 380},${Math.sin(a) * 380} ${Math.cos(b) * 380},${Math.sin(b) * 380}`);
    rays.appendChild(p);
  }
  root.appendChild(rays);
  const head = node("div", "cele-head", root);
  head.textContent = cards.length > 1 ? `${cards.length} new postcards!` : "New postcard!";
  const hint = node("div", "cele-hint", root);
  hint.textContent = "Tap a postcard to read it";

  let hurry = false, opened = null;
  root.addEventListener("click", (e) => { const c = e.target.closest(".cele-card"); if (c) opened = c.dataset.id; hurry = true; });
  const hold = async (ms) => { const end = performance.now() + ms; while (!hurry && performance.now() < end) await wait(40); };

  fade(dim, 1, 260);
  let spin = null;
  if (!reduced) {
    fade(rays, 1, 320);
    spin = rays.animate([{ transform: "rotate(0deg) scale(0.92)" }, { transform: "rotate(360deg) scale(1.06)" }], { duration: 9000, iterations: Infinity });
    head.animate([{ transform: "scale(0.4)", opacity: 0 }, { transform: "scale(1.18)", opacity: 1, offset: 0.7 }, { transform: "scale(1)", opacity: 1 }], { duration: 480, easing: BOUNCE, fill: "forwards" });
  } else fade(head, 1, 300);

  // The reveal: each postcard flips in, then the day stamp slams down.
  const els = [];
  for (let i = 0; i < shown.length; i++) {
    const c = shown[i], spot = shown.length > 1 ? STACK[i + 3 - shown.length] : { x: 0, y: 0, r: 0 };
    const card = node("button", "cele-card", root);
    card.dataset.id = c.id;
    card.style.translate = `${spot.x}px ${spot.y}px`;
    card.style.rotate = `${spot.r}deg`;
    const top = node("span", "cele-kind", card); top.textContent = c.kind;
    const art = node("span", "cele-art", card); art.innerHTML = c.art;
    const title = node("span", "cele-title", card); title.textContent = c.title;
    const stamp = node("span", "cele-stamp", card); stamp.innerHTML = `DAY<b>${Number(c.day) || ""}</b>`;
    els.push({ card, c, spot });
    if (reduced) { card.style.opacity = "1"; stamp.style.opacity = "1"; continue; }
    await card.animate(
      [{ transform: "perspective(800px) rotateY(-100deg) scale(0.5)", opacity: 0 }, { transform: "perspective(800px) rotateY(12deg) scale(1.08)", opacity: 1, offset: 0.7 }, { transform: "perspective(800px) rotateY(0) scale(1)", opacity: 1 }],
      { duration: 560, easing: "cubic-bezier(.2,.8,.3,1)", fill: "forwards" }).finished;
    const at = centre(card);
    confetti(root, at.x, at.y, i === shown.length - 1 ? 40 : 14);
    await wait(i === shown.length - 1 ? 240 : 110);
    await stamp.animate([{ transform: "scale(3.4) rotate(-40deg)", opacity: 0 }, { transform: "scale(1) rotate(-12deg)", opacity: 1 }], { duration: 170, easing: "cubic-bezier(.7,0,1,.5)", fill: "forwards" }).finished;
    jolt(); splat(root, stamp);
    card.animate([{ scale: "1 1" }, { scale: "1.05 0.92" }, { scale: "1 1" }], { duration: 220, easing: "ease-out" });
    card.style.opacity = "1"; stamp.style.opacity = "1"; stamp.style.transform = "rotate(-12deg)";
    await wait(220);
  }

  fade(hint, 1, 300);
  await hold(shown.length > 1 ? 1500 : 1300);
  if (opened) { hooks.open(opened); return; }

  fade(head, 0, 200); fade(hint, 0, 150); fade(dim, 0, 420);
  if (spin) fade(rays, 0, 300).then(() => spin.cancel());

  // The flight: each postcard winds up and arcs into the Journal tab, leaving the brand's dotted trail.
  const flights = els.map(({ card, c, spot }, i) => wait(i * 160).then(() => fly(root, card, spot, hooks, reduced).then(() => hooks.arrive(c.id))));
  await Promise.all(flights);
  cards.forEach((c) => hooks.arrive(c.id));
  await wait(reduced ? 0 : 500);
  hooks.done(cards.length, lastId);
}

async function fly(root, card, spot, hooks, reduced) {
  const tab = hooks.target();
  const to = tab && inView(tab) ? centre(tab) : { x: innerWidth / 2, y: innerHeight - 30 };
  if (reduced) { await fade(card, 0, 300); arrive(root, hooks); return; }
  const from = centre(card);
  card.getAnimations().forEach((a) => a.cancel());
  card.style.translate = "none"; card.style.rotate = "none"; card.style.margin = "0";
  card.style.left = `${from.x - card.offsetWidth / 2}px`; card.style.top = `${from.y - card.offsetHeight / 2}px`;
  await card.animate([{ transform: `rotate(${spot.r}deg) scale(1)` }, { transform: `rotate(${spot.r - 6}deg) scale(1.08)` }], { duration: 140, fill: "forwards" }).finished;
  card.getAnimations().forEach((a) => a.cancel());
  const ctrl = { x: (from.x + to.x) / 2 + 130, y: Math.min(from.y, to.y) - 90 };
  await new Promise((done) => {
    const t0 = performance.now(), dur = 760; let last = null;
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, u = 1 - e;
      const x = u * u * from.x + 2 * u * e * ctrl.x + e * e * to.x, y = u * u * from.y + 2 * u * e * ctrl.y + e * e * to.y;
      card.style.transform = `translate(${x - from.x}px, ${y - from.y}px) scale(${1.08 - 1.0 * e}) rotate(${spot.r - 6 + 34 * e}deg)`;
      if (!last || Math.hypot(x - last.x, y - last.y) > 15) {
        last = { x, y };
        const dot = node("i", "cele-bit cele-dot", root);
        dot.style.left = `${x - 4}px`; dot.style.top = `${y - 4}px`;
        dot.animate([{ opacity: 0.95 }, { opacity: 0.95, offset: 0.5 }, { opacity: 0 }], { duration: 1000, fill: "forwards" }).finished.then(() => dot.remove());
      }
      if (t < 1) requestAnimationFrame(step); else done();
    };
    requestAnimationFrame(step);
  });
  card.remove();
  arrive(root, hooks, to);
}

// The landing: the tab bounces, sends out a ring and a small burst, and its badge counts up.
function arrive(root, hooks, at) {
  const tab = hooks.target();
  if (tab) tab.animate([{ transform: "scale(1)" }, { transform: "scale(1.45) translateY(-5px)" }, { transform: "scale(0.92)" }, { transform: "scale(1)" }], { duration: 540, easing: BOUNCE });
  if (!at || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const ring = node("i", "cele-bit cele-ring", root);
  ring.style.left = `${at.x - 24}px`; ring.style.top = `${at.y - 24}px`;
  ring.animate([{ transform: "scale(0.3)", opacity: 1 }, { transform: "scale(2)", opacity: 0 }], { duration: 650, easing: "ease-out", fill: "forwards" }).finished.then(() => ring.remove());
  confetti(root, at.x, at.y - 10, 12, 0.5);
}

function confetti(root, x, y, n, size = 1) {
  for (let i = 0; i < n; i++) {
    const bit = node("i", "cele-bit", root);
    const a = Math.random() * Math.PI * 2, d = (70 + Math.random() * 110) * size, dx = Math.cos(a) * d, dy = Math.sin(a) * d - 50 * size;
    const s = 6 + Math.random() * 6;
    bit.style.cssText += `left:${x - s / 2}px;top:${y - s / 2}px;width:${s}px;height:${s}px;border-radius:${i % 3 ? "2px" : "50%"};background:${COLOURS[i % COLOURS.length]}`;
    bit.animate(
      [{ transform: "translate(0,0) rotate(0)", opacity: 1 }, { transform: `translate(${dx}px,${dy}px) rotate(${180 + i * 30}deg)`, opacity: 1, offset: 0.45 }, { transform: `translate(${dx * 1.25}px,${dy + 220 * size}px) rotate(${360 + i * 40}deg)`, opacity: 0 }],
      { duration: 1300 + Math.random() * 500, easing: "cubic-bezier(.2,.6,.4,1)", fill: "forwards" }).finished.then(() => bit.remove());
  }
}

function jolt() {
  const app = document.getElementById("app");
  const moves = [[0, 0], [-6, 3], [6, -3], [-4, 2], [3, -1], [0, 0]].map(([x, y]) => ({ transform: `translate(${x}px, ${y}px)` }));
  app.animate(moves, { duration: 280, easing: "ease-out" });
  document.querySelector(".cele")?.animate(moves, { duration: 280, easing: "ease-out" });
}

function splat(root, stamp) {
  const at = centre(stamp);
  for (let i = 0; i < 9; i++) {
    const drop = node("i", "cele-bit", root);
    const a = Math.random() * Math.PI * 2, d = 44 + Math.random() * 22;
    drop.style.cssText += `left:${at.x - 3}px;top:${at.y - 3}px;width:6px;height:6px;border-radius:50%;background:#FF5A1F`;
    drop.animate([{ transform: "translate(0,0) scale(1.5)", opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px) scale(0.5)`, opacity: 0 }], { duration: 440, easing: "ease-out", fill: "forwards" }).finished.then(() => drop.remove());
  }
}
