import { VESSELS, WAYPOINTS, HIDDEN, DAILY, DAILY_GLYPHS, FAMILIES, NAME_FIRST, NAME_SECOND, LONG_NAMES, PARTING_LINES, RELAY_OFFERS, CITIES, FRIEND_NAMES, REACTIONS, PRICES } from "./data.js";
import * as SANDBOX from "./sandbox.js";
// The pair fills one vessel at a time, in order: each starts empty once the one before it is full.
// The longest vessels wait for the whole collective's totals and aren't on a pair's road.
const PAIR_MAX_MI = 500;
const JOURNEY = (() => { let at = 0; return VESSELS.filter((v) => v.mi <= PAIR_MAX_MI).map((v) => { const start = at; at += v.mi; return { ...v, start, end: at }; }); })();
const journeyOf = (id) => JOURNEY.find((v) => v.id === id);
const wpAt = (w) => { const v = journeyOf(w.vessel); return v ? v.start + w.mi : Infinity; };
const fillOf = (v, total) => Math.max(0, Math.min(1, (total - v.start) / v.mi));
const currentVessel = (total) => JOURNEY.find((v) => total < v.end) || null;
const fullCount = (total) => JOURNEY.filter((v) => total >= v.end).length;
import { LOCAL, LOCAL_MILES, findLocal } from "./local.js";
import { TAGLINE, SUPPORT_EMAIL } from "./config.js";
/* ------------------------------------------------------------------ */
/* Storage and state                                                   */
/* ------------------------------------------------------------------ */
const KEY = "longwalk.v1";
const DAY = 86400000;
const JAR = "M26 34H74Q84 34 84 46V84Q84 94 74 94H26Q16 94 16 84V46Q16 34 26 34Z";
const makeCode = () => Array.from({ length: 6 }, () => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(Math.random() * 32)]).join("");
const freshState = () => ({
v: 1, onboarded: false, birth: null, height: null, keeper: false, units: "mi", style: "daynight", dayNight: "auto",
simOffset: 0, walk: null, log: [], health: {}, resting: false, seen: {},
friends: [], letters: [], walkTo: null, myCity: "Chicago", code: makeCode(),
admin: false, view: "free", seenColl: {}, collInit: false,
nodLog: [], walks: [], liveWalk: null,
live: false, srv: null, comm: null, nodSeenAt: 0, sentToday: 0, stopsV: 1
});
let S = (() => { try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : freshState(); } catch (e) { return freshState(); } })();
const KEEPER_STYLES = ["jars", "medals"];
if (!["daynight", ...KEEPER_STYLES].includes(S.style)) S.style = "daynight";
if (!S.dayNight) S.dayNight = "auto";
if (!S.seenColl) S.seenColl = {};
if (!S.view) S.view = S.admin ? "admin" : "free";
if (!S.nodLog) S.nodLog = [];
if (!S.walks) S.walks = [];
const darkQuery = window.matchMedia("(prefers-color-scheme: dark)");
const nightNow = () => S.dayNight === "night" || (S.dayNight !== "day" && darkQuery.matches);
const look = () => (S.style !== "daynight" && S.keeper && KEEPER_STYLES.includes(S.style) ? S.style : nightNow() ? "stars" : "plates");
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* private mode */ } };
// The admin is acting as a test walker. A new one starts walking at once, as if they had just joined,
// and never sees the welcome screen (which could start a real walk).
const testWalker = SANDBOX.current();
if (testWalker && !S.onboarded) {
S = { ...freshState(), onboarded: true, live: true, admin: true, view: "free", keeper: false };
S.walk = { live: true, startedAt: Date.now(), dayOffset: 0, inherited: 0, family: 0, you: testWalker.name, them: null, history: [], status: "waiting" };
save();
}
if (testWalker) S.admin = true;
let route = { name: S.onboarded ? "cabinet" : "welcome" };
let ui = { sheet: null, draft: "", onboard: { birth: "", height: "", pick: null }, joining: false, pendingAdmin: null };
const LIVE = true;
const live = () => LIVE && !!S.live;
let apiP = null;
let apiSync = null;
const API = () => (apiP = apiP || import("./api.js").then((m) => (apiSync = m)));
/* ------------------------------------------------------------------ */
/* Time, numbers, formatting                                           */
/* ------------------------------------------------------------------ */
const now = () => Date.now() + (live() ? 0 : S.simOffset || 0);
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const startOfDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const r2 = (n) => Math.round(n * 100) / 100;
const KM = 1.60934;
const unit = () => (S.units === "km" ? "km" : "mi");
const conv = (mi) => (S.units === "km" ? mi * KM : mi);
const fmt = (mi, dec) => {
const v = conv(mi);
const places = dec !== undefined ? dec : v < 10 ? 1 : 0;
return v.toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places });
};
const stepInches = () => (S.height || 67) * 0.414;
const stepsFor = (mi) => Math.round((mi * 63360) / stepInches());
const milesFor = (steps) => (steps * stepInches()) / 63360;
const fmtSteps = (n) => n.toLocaleString("en-US");
const HEIGHTS = Array.from({ length: 31 }, (_, k) => 54 + k); // 4'6" to 7'0"
const heightLabel = (inch) => `${Math.floor(inch / 12)}'${inch % 12}" · ${Math.round(inch * 2.54)} cm`;
const heightSelect = (id, val) => `<select id="${id}"><option value="">Skip for now</option>${HEIGHTS.map((h) => `<option value="${h}"${String(val) === String(h) ? " selected" : ""}>${heightLabel(h)}</option>`).join("")}</select>`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const hash = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
const rnd = (str) => { let h = 2166136261; for (const ch of str) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
const COLL_START = new Date(2026, 11, 1).getTime();
const AVG_STEPS_PER_MI = 2286;
const COLL_MILESTONES = [
{ id: "laps", mi: 248.5, name: "A thousand laps of a track", way: "of the way to a thousand laps of a track", line: "Everyone together has walked a thousand laps of a running track.", color: "#C98B5B", glyph: "track" },
{ id: "michigan", mi: 307, name: "The length of Lake Michigan", way: "of the way down Lake Michigan", line: "Together, everyone has walked the whole length of Lake Michigan, top to bottom.", color: "#6FA3C8", glyph: "wave" },
{ id: "millionsteps", mi: Math.round(1e6 / AVG_STEPS_PER_MI), name: "A million steps", way: "of the way to a million steps", line: "One million steps, walked by strangers who never met.", color: "#E3A94B", glyph: "steps" },
{ id: "rome", mi: 891, name: "London to Rome", way: "of the way from London to Rome", line: "Everyone's steps together now stretch from London to Rome.", color: "#C77D5A", glyph: "globe" },
{ id: "danube", mi: 1771, name: "The Danube, end to end", way: "of the way down the Danube", line: "From the Black Forest to the Black Sea, walked together.", color: "#7FB3AE", glyph: "wave" },
{ id: "mississippi", mi: 2340, name: "The Mississippi River", way: "of the way down the Mississippi", line: "Everyone together has followed the Mississippi from Lake Itasca to the Gulf.", color: "#5E8FA8", glyph: "wave" },
{ id: "coast", mi: 2790, name: "Coast to coast", way: "of the way from New York to Los Angeles", line: "New York to Los Angeles, every mile of it on foot.", color: "#D9A05B", glyph: "globe" },
{ id: "atlantic", mi: 3459, name: "Across the Atlantic", way: "of the way across the Atlantic", line: "Together, everyone has walked the distance from New York to London.", color: "#4F7FA6", glyph: "wave" },
{ id: "core", mi: 3959, name: "To the center of the Earth", way: "of the way to the center of the Earth", line: "Everyone's steps, pointed straight down, would now reach the Earth's core.", color: "#D0684A", glyph: "globe" },
{ id: "tenmillionsteps", mi: Math.round(1e7 / AVG_STEPS_PER_MI), name: "Ten million steps", way: "of the way to ten million steps", line: "Ten million steps, and each one was somebody's walk.", color: "#E3A94B", glyph: "steps" },
{ id: "through", mi: 7918, name: "Through the Earth", way: "of the way through the Earth and out the other side", line: "Straight through the planet and out the other side, together.", color: "#B5654A", glyph: "globe" },
{ id: "poles", mi: 12430, name: "Pole to pole", way: "of the way from the North Pole to the South Pole", line: "Everyone together has walked from the North Pole to the South Pole.", color: "#A9C4D6", glyph: "globe" },
{ id: "satellites", mi: 22236, name: "Up to the weather satellites", way: "of the way up to the weather satellites", line: "Everyone's steps, stacked straight up, now reach the satellites that watch the weather.", color: "#8C9BC9", glyph: "orbit" },
{ id: "earth", mi: 24901, name: "Around the world", way: "of the way around the world", line: "Together, everyone has walked the distance around the Earth at the equator.", color: "#4E9F8A", glyph: "globe" },
{ id: "hundredmillionsteps", mi: Math.round(1e8 / AVG_STEPS_PER_MI), name: "A hundred million steps", way: "of the way to a hundred million steps", line: "A hundred million steps, taken one walk at a time.", color: "#E3A94B", glyph: "steps" },
{ id: "halfmoon", mi: 119428, name: "Halfway to the Moon", way: "of the way to the halfway point to the Moon", line: "Halfway there, and the Moon is getting bigger.", color: "#C7CCDA", glyph: "moon" },
{ id: "moon", mi: 238855, name: "To the Moon", way: "of the way to the Moon", line: "Everyone's steps, added together, now reach the Moon.", color: "#B9C2D6", glyph: "moon" },
{ id: "earth10", mi: 249010, name: "Ten times around the world", way: "of the way to ten laps of the Earth", line: "Everyone together has now circled the Earth ten times.", color: "#5FA894", glyph: "globe" },
{ id: "billion", mi: Math.round(1e9 / AVG_STEPS_PER_MI), name: "A billion steps", way: "of the way to a billion steps", line: "One billion steps, taken by strangers walking together.", color: "#E3A94B", glyph: "steps" },
{ id: "moonback", mi: 477710, name: "To the Moon and back", way: "of the way to the Moon and back", line: "There and back again, one step at a time.", color: "#9CCBEA", glyph: "moon" },
{ id: "webb", mi: 932057, name: "Out to the Webb telescope", way: "of the way out to the Webb telescope", line: "Everyone's steps now reach the telescope parked nearly a million miles out, looking back at the start of everything.", color: "#D8B25A", glyph: "orbit" },
{ id: "moonorbit", mi: 1500764, name: "Once around the Moon's orbit", way: "of the way around the Moon's orbit", line: "Together, everyone has traced the Moon's whole path around the Earth.", color: "#AEB7CC", glyph: "orbit" },
{ id: "earth100", mi: 2490100, name: "A hundred times around the world", way: "of the way to a hundred laps of the Earth", line: "Everyone together has now circled the Earth a hundred times.", color: "#7FB3AE", glyph: "globe" },
{ id: "tenbillion", mi: Math.round(1e10 / AVG_STEPS_PER_MI), name: "Ten billion steps", way: "of the way to ten billion steps", line: "Ten billion steps, every one of them walked together.", color: "#F2C66D", glyph: "steps" },
{ id: "venus", mi: 23600000, name: "To Venus", way: "of the way to Venus at its closest", line: "Everyone's steps together would now reach Venus when it swings closest.", color: "#E8C98A", glyph: "planet" },
{ id: "mars", mi: 33900000, name: "To Mars", way: "of the way to Mars at its closest", line: "As far as Mars on its nearest pass, walked by everyone together.", color: "#C8613F", glyph: "planet" },
{ id: "sun", mi: 92955807, name: "To the Sun", way: "of the way to the Sun", line: "Everyone's steps together now reach the Sun.", color: "#F0A35E", glyph: "sun" }
];
function collective(t, mine) {
if (live()) {
const c = S.comm || {};
const mi = Math.max(Number(c.miles) || 0, mine || 0);
return { mi, steps: Math.round(mi * AVG_STEPS_PER_MI), walkers: Number(c.today) || 0, everyone: Number(c.walkers) || 0 };
}
const n = Math.max(0, Math.floor((t - COLL_START) / DAY));
const walkers = 1200 + 160 * n;
const frac = Math.max(0, Math.min(1, (t - startOfDay(t) - 7 * 3600000) / (15 * 3600000)));
const mi = 2.3 * (1200 * n + 80 * n * Math.max(0, n - 1)) + 2.3 * walkers * frac + (mine || 0);
return { mi, steps: Math.round(mi * AVG_STEPS_PER_MI), walkers };
}
const GLYPHS = {
globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z"/>',
sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
steps: '<ellipse cx="8.5" cy="8" rx="3" ry="4.5"/><ellipse cx="15.5" cy="15.5" rx="3" ry="4.5"/>',
track: '<rect x="3" y="6" width="18" height="12" rx="6"/><rect x="7" y="9.5" width="10" height="5" rx="2.5"/>',
wave: '<path d="M2 9c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5 0M2 15c2.5-2.5 5-2.5 7.5 0s5 2.5 7.5 0 3.5-2 5 0"/>',
orbit: '<circle cx="12" cy="12" r="3"/><ellipse cx="12" cy="12" rx="10" ry="4.5" transform="rotate(-25 12 12)"/>',
planet: '<circle cx="12" cy="12" r="5.5"/><path d="M5.5 15.5C2 18 3 19.5 7 18.5S17 14 20 10.5 20.5 6 17 7.5"/>'
};
const glyphSVG = (k, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPHS[k]}</svg>`;
const isAdmin = () => S.admin && S.view === "admin";
const VIEWS = ["admin", "free", "keeper"];
function setView(v) { S.view = v; S.keeper = v !== "free"; save(); }
let lastYour = 0;
const firstSentence = (t) => { const m = t.match(/^.*?[.!?](\s|$)/); return m ? m[0].trim() : t; };
/* ------------------------------------------------------------------ */
/* Miles                                                               */
/* ------------------------------------------------------------------ */
function simMilesByDay(since, until, pace, seed) {
const out = {};
if (!since || until <= since) return out;
for (let d = startOfDay(since); d < until; d += DAY) {
const key = dayKey(d + 3600000);
const winStart = d + 7 * 3600000, winEnd = d + 22 * 3600000;
const a = Math.max(winStart, since), b = Math.min(winEnd, until);
if (b <= a) continue;
const jitter = 0.55 + 0.9 * hash(seed + key);
out[key] = (out[key] || 0) + pace * jitter * ((b - a) / (winEnd - winStart));
}
return out;
}
function elsewhereSegments() {
const w = S.walk; if (!w) return [];
const segs = (w.history || []).slice();
if (w.them) segs.push(w.them);
return segs;
}
function theirByDay() {
const t = now(), out = {};
if (live()) {
const P = S.srv && S.srv.pair;
if (P) for (const k in P.partner_days) out[k] = Number(P.partner_days[k]) || 0;
return out;
}
for (const seg of elsewhereSegments()) {
const m = simMilesByDay(seg.since, seg.until || t, seg.pace, seg.name);
for (const k in m) out[k] = (out[k] || 0) + m[k];
}
return out;
}
function yourByDay() {
const out = {};
for (const e of S.log) out[e.day] = (out[e.day] || 0) + e.mi;
for (const k in S.health) out[k] = (out[k] || 0) + S.health[k];
if (live() && S.walk) {
const P = S.srv && S.srv.pair;
if (!countsSolo() && !P) return {}; // waiting for a Trailmate before any miles count
const start = countsSolo() || !P.started_at ? dayKey(S.walk.startedAt) : dayKey(Date.parse(P.started_at));
for (const k of Object.keys(out)) if (k < start) delete out[k];
const srv = (S.srv && S.srv.my_days) || {};
for (const k in srv) if (k >= start) out[k] = Math.max(out[k] || 0, Number(srv[k]) || 0);
}
return out;
}
// Whether miles walked before pairing count. The server's setting wins once it carries one.
function countsSolo() { const W = S.srv && S.srv.walker; return W && typeof W.count_solo === "boolean" ? W.count_solo : !(S.walk && S.walk.waitForPair); }
// A walker still waiting for their first Trailmate walks alone, so their numbers leave out "together" and "pair".
const alone = () => !!(S.walk && S.walk.status === "waiting" && !S.walk.them);
const tog = (s = " together") => (alone() ? "" : s);
const firstPostcardSteps = (mi) => Math.max(10, Math.round(stepsFor(mi) / 10) * 10);
const sum =(o) => Object.values(o).reduce((a, b) => a + b, 0);
function totals() {
const you = yourByDay(), them = theirByDay();
const yourTotal = sum(you), theirTotal = sum(them);
const pair = (S.walk ? S.walk.inherited || 0 : 0) + yourTotal + theirTotal;
const today = dayKey(now());
return { you, them, yourTotal, theirTotal, pair, todayYou: you[today] || 0, todayThem: them[today] || 0 };
}
function currentThemSince() { return S.walk && S.walk.them ? S.walk.them.since : now(); }
function theirMilesSince(t0) { const m = simMilesByDay(Math.max(t0, currentThemSince()), now(), S.walk.them ? S.walk.them.pace : 0, S.walk.them ? S.walk.them.name : ""); return sum(m); }
function yourMilesSince(t0) {
let total = 0;
for (const e of S.log) if (e.at >= t0) total += e.mi;
const startKey = dayKey(t0);
for (const k in S.health) if (k >= startKey) total += S.health[k];
return total;
}
function yourPace() {
const you = yourByDay(); const t = now(); let total = 0;
for (let i = 1; i <= 7; i++) total += you[dayKey(t - i * DAY)] || 0;
return Math.max(1.5, total / 7 || 3);
}
/* ------------------------------------------------------------------ */
/* Walk lifecycle                                                       */
/* ------------------------------------------------------------------ */
const dayNumber = () => (S.walk ? Math.floor((now() - S.walk.startedAt) / DAY) + 1 + (S.walk.dayOffset || 0) : 1);
function themName() {
const w = S.walk; if (!w || !w.them) return null;
return (now() - w.them.since) / DAY >= 99 ? (LONG_NAMES[w.them.name] || w.them.name) : w.them.name;
}
function youName() {
const w = S.walk; if (!w) return "";
return w.them && (now() - w.them.since) / DAY >= 99 ? (LONG_NAMES[w.you] || w.you) : w.you;
}
function startFresh() {
const fam = Math.floor(Math.random() * FAMILIES.length);
S.walk = { startedAt: now(), dayOffset: 0, inherited: 0, family: fam, you: FAMILIES[fam][0], them: null, history: [],
status: "waiting", matchAt: Date.now() + 6000, nextName: 1, parting: null };
}
function startRelay(offer) {
S.walk = { startedAt: now(), dayOffset: offer.day - 1, inherited: offer.miles, family: offer.family, you: offer.next,
them: { name: offer.stay, pace: offer.pace, since: now() }, history: [], status: "active", nextName: FAMILIES[offer.family].indexOf(offer.next) + 1, parting: null, relay: { since: now(), rewarded: false } };
for (const v of JOURNEY) if (v.end <= offer.miles) S.seen[v.id] = { at: now(), day: offer.day, inherited: true };
for (const w of WAYPOINTS) if (wpAt(w) <= offer.miles) S.seen[w.id] = { at: now(), day: offer.day, inherited: true };
}
function nextFamilyName() {
const w = S.walk; const fam = FAMILIES[w.family];
let idx = w.nextName; if (fam[idx % fam.length] === w.you) idx++;
w.nextName = idx + 1;
return fam[idx % fam.length];
}
function matchElsewhere() {
const w = S.walk;
w.them = { name: nextFamilyName(), pace: Math.max(1.8, Math.min(4, yourPace())), since: now() };
w.status = "active";
}
function stepOff() {
const w = S.walk; if (!w || !w.them) return;
w.them.until = now();
w.history = (w.history || []).concat([w.them]);
w.lastName = w.them.name;
w.them = null;
w.status = "handoff";
w.parting = Math.random() < 0.75 ? PARTING_LINES[Math.floor(Math.random() * PARTING_LINES.length)] : null;
}
function welcomeWalker() {
const w = S.walk;
const name = nextFamilyName();
w.them = { name, pace: Math.max(1.8, Math.min(4, yourPace())), since: now() };
w.status = "active";
w.intro = { name, prev: w.lastName, at: now(), mile: totals().pair };
}
/* ------------------------------------------------------------------ */
/* The real walk: syncing with the server                               */
/* ------------------------------------------------------------------ */
let syncing = false, syncAgain = false, lastComm = 0;
const softRender = () => { route.keepScroll = true; render(); route.keepScroll = false; };
function localDays() {
const out = {};
for (const e of S.log) out[e.day] = (out[e.day] || 0) + e.mi;
for (const k in S.health) out[k] = (out[k] || 0) + S.health[k];
return out;
}
async function pushMiles(api) {
const mine = localDays(), srv = (S.srv && S.srv.my_days) || {}, t = Date.now();
for (const k of [dayKey(t), dayKey(t - DAY), dayKey(t - 2 * DAY)]) {
if ((mine[k] || 0) > (Number(srv[k]) || 0) + 0.004) {
try { await api.logMiles(k, Math.min(100, mine[k])); } catch (err) { /* a day the server no longer takes */ }
}
}
}
let postcardsPulled = false;
async function syncPostcards(api) {
if (!S.seen) return;
try {
if (!postcardsPulled) {
const srv = await api.myPostcards() || {};
for (const [id, c] of Object.entries(srv)) if (!S.seen[id] && cardOf(id)) S.seen[id] = { at: Number(c.at) || now(), day: c.day == null ? null : Number(c.day), me: c.me || null, with: c.with || null, inherited: !!c.inherited, synced: true };
postcardsPulled = true;
}
const up = {};
for (const [id, c] of Object.entries(S.seen)) if (!c.synced && cardOf(id)) up[id] = { at: Math.round(Number(c.at) || now()), day: Number.isFinite(Number(c.day)) && c.day != null ? Math.round(Number(c.day)) : null, me: c.me || null, with: c.with || null, inherited: !!c.inherited };
const ids = Object.keys(up).slice(0, 400);
if (ids.length) { const part = {}; for (const id of ids) part[id] = up[id]; await api.savePostcards(part); for (const id of ids) S.seen[id].synced = true; }
} catch (err) { /* postcards sync next time */ }
}
async function refresh() {
if (!live()) return;
if (syncing) { syncAgain = true; return; }
syncing = true;
try {
const api = await API();
await pushMiles(api);
applyServer(await api.state());
await syncPostcards(api);
if (Date.now() - lastComm > 60000) { lastComm = Date.now(); try { S.comm = await api.totals(); } catch (err) { /* next time */ } }
if (srvWalk()) await loadWalkStatus();
S.offline = false;
save();
const P = S.srv && S.srv.pair;
api.listenNods(P ? P.id : null, () => refresh()).catch(() => {});
} catch (err) {
const api = await API().catch(() => null);
if (api && (err instanceof api.SignedOut || err instanceof api.NeedsAge)) {
const keep = { units: S.units, style: S.style, dayNight: S.dayNight, admin: S.admin, view: S.view, keeper: S.keeper };
S = { ...freshState(), ...keep }; save(); syncing = false;
if (err instanceof api.NeedsAge) { ui.onboard.signedIn = true; go("age"); }
else { go("signin"); toast("You've been signed out. Sign in again to pick up your walk."); }
return;
}
if (api && err instanceof api.Gone && testWalker) { SANDBOX.goHome(true); return; }
if (api && err instanceof api.Gone) { api.forget(); S = freshState(); save(); go("welcome"); toast("This phone's walk is no longer on Elsewhere. You can start a new one."); syncing = false; return; }
S.offline = true;
}
syncing = false;
if (syncAgain) { syncAgain = false; refresh(); return; }
if (!ui.sheet && route.name !== "settings") softRender();
}
function applyServer(st) {
const prev = S.srv; S.srv = st;
const W = st && st.walker; if (!W) return;
const P = st.pair, L = st.last_pair;
const w = S.walk || (S.walk = {});
Object.assign(w, { live: true, startedAt: Date.parse(W.walk_started_at || W.joined_at), dayOffset: 0, inherited: Number(W.carried) || 0, family: W.family, you: P ? P.my_name : W.name, history: [] });
S.resting = !!W.resting;
S.sentToday = Number(st.sent_today) || 0;
if (P) {
const fresh = !prev || !prev.pair || prev.pair.id !== P.id;
w.them = { name: P.partner_name, since: Date.parse(P.started_at), live: true, resting: !!P.partner_resting };
if (fresh && prev && prev.walker) {
if (prev.last_pair && !prev.last_pair.by_me) w.intro = { name: P.partner_name, prev: prev.last_pair.partner_name, at: now(), mile: totals().pair };
}
w.status = "active"; w.after = null;
S.nodLog = P.nods.map((n) => ({ from: n.mine ? "you" : "them", name: P.partner_name, at: Date.parse(n.at), pair: true })).reverse();
const theirs = S.nodLog.filter((n) => n.from === "them"), newest = theirs.reduce((m, n) => Math.max(m, n.at), 0);
if (!S.nodSeenAt) S.nodSeenAt = newest || 1;
else if (newest > S.nodSeenAt) {
const k = theirs.filter((n) => n.at > S.nodSeenAt).length;
showNodIn(k > 1 ? `${P.partner_name} nodded at you ${k} times.` : `${P.partner_name} nodded at you.`);
S.nodSeenAt = newest;
}
return;
}
w.them = null; S.nodLog = [];
if (st.waiting) { w.status = "waiting"; return; }
if (L && L.by_me) { w.status = "finished"; return; }
if (L) {
w.lastName = L.partner_name;
w.parting = L.parting != null ? PARTING_LINES[L.parting] || null : null;
const a = w.after && w.after.end && Date.parse(w.after.end) === Date.parse(L.ended_at) ? w.after : null;
if (!a) w.status = "handoff";
else if (a.choice === "hold" && now() < a.until) { w.status = "holding"; w.holdUntil = a.until; }
else if (a.choice === "hold") { w.after = null; w.status = "handoff"; }
else w.status = "alone";
return;
}
w.status = "waiting";
}
async function joinLive(agreed = true) {
if (ui.joining) return;
ui.joining = true; softRender();
try {
const api = await API();
const taken = (await api.start(agreed, agreed ? ui.onboard.name : null)) === "taken";
const keep = { units: S.units, style: S.style, dayNight: S.dayNight, admin: S.admin, view: S.view, keeper: S.keeper };
const birth = ui.onboard.birth || S.birth, height = ui.onboard.height ? Number(ui.onboard.height) : S.height;
S = { ...freshState(), ...keep, birth, height, onboarded: true, live: true };
S.walk = { live: true, startedAt: Date.now(), dayOffset: 0, inherited: 0, family: 0, you: "", them: null, history: [], status: "waiting" };
save();
ui.joining = false;
await refresh();
if (taken) { const n = ui.onboard.name; ui.quiz = null; ui.pairAfterName = true; go("name"); toast(`Someone just took ${n}. Here are five more.`); return; }
go("cabinet");
if (ui.pendingAdmin) { const code = ui.pendingAdmin; ui.pendingAdmin = null; tryAdmin(code); }
return;
} catch (err) {
const api = await API().catch(() => null);
if (api && err instanceof api.NeedsAge) { ui.joining = false; ui.onboard.signedIn = true; go("age"); return; }
if (api && err instanceof api.SignedOut) { ui.joining = false; go("signin"); return; }
toast(err && err.message === "busy" ? "A lot of people are joining right now. Try again in a few minutes." : "Elsewhere couldn't connect. Check your signal and try again.");
}
ui.joining = false; softRender();
}
function afterLeg(choice, extra = {}) {
const L = S.srv && S.srv.last_pair;
S.walk.after = { end: L ? L.ended_at : null, choice, ...extra };
}
/* ------------------------------------------------------------------ */
/* Hidden vessels, postcards                                            */
/* ------------------------------------------------------------------ */
function moonAge(t) { const ref = Date.UTC(2000, 0, 6, 18, 14); const syn = 29.530588853; return ((((t - ref) / DAY) % syn) + syn) % syn; }
function isPalindrome(n) { const s = String(n); return s.length >= 3 && s === s.split("").reverse().join(""); }
function hiddenFound(T) {
const found = new Set();
if (T.yourTotal >= 0.186) found.add("h-light");
const nightMiles = {};
for (const e of S.log) {
const d = new Date(e.at), h = d.getHours();
if (h >= 2 && h < 4) nightMiles[e.day] = (nightMiles[e.day] || 0) + e.mi;
if (h >= 21) { const age = moonAge(e.at); if (age > 13.8 && age < 15.8) found.add("h-moon"); }
}
if (Object.values(nightMiles).some((m) => m >= 1)) found.add("h-lighthouse");
for (const k in T.you) {
if (T.you[k] <= 0) continue;
const md = k.slice(5);
if (md === "04-14" || md === "04-15") found.add("h-iceberg");
if (md === "05-29") found.add("h-summit");
if (md === "12-21") found.add("h-solstice");
const th = T.them[k] || 0;
if (T.you[k] >= 0.5 && th >= 0.5 && Math.abs(T.you[k] - th) < 0.005) found.add("h-mirror");
}
if (isPalindrome(Math.floor(T.pair))) found.add("h-palindrome");
// The rest of the hidden postcards describe their own rule in data.js (on, nightOn, hours, dayMi, pairDayMi, pairMi, walkDay, fri13).
const walkedDays = Object.keys(T.you).filter((k) => T.you[k] > 0);
const pairDay = (k) => (T.you[k] || 0) + (T.them[k] || 0);
for (const h of HIDDEN) {
if (found.has(h.id)) continue;
let ok = false;
if (h.on) ok = walkedDays.some((k) => h.on.includes(k.slice(5)) || h.on.includes(k));
else if (h.nightOn) ok = S.log.some((e) => new Date(e.at).getHours() >= 21 && h.nightOn.includes(dayKey(e.at).slice(5)));
else if (h.hours) { const m = {}; for (const e of S.log) { const hr = new Date(e.at).getHours(); if (hr >= h.hours[0] && hr < h.hours[1]) m[e.day] = (m[e.day] || 0) + e.mi; } ok = Object.values(m).some((x) => x >= (h.mi || 1)); }
else if (h.dayMi) ok = walkedDays.some((k) => T.you[k] >= h.dayMi);
else if (h.pairDayMi) ok = walkedDays.some((k) => pairDay(k) >= h.pairDayMi);
else if (h.pairMi) ok = T.pair >= h.pairMi;
else if (h.walkDay) ok = dayNumber() >= h.walkDay;
else if (h.fri13) ok = walkedDays.some((k) => k.slice(8) === "13" && new Date(`${k}T12:00:00`).getDay() === 5);
if (ok) found.add(h.id);
}
return found;
}
// Today's checkpoint: one short distance a day, the same all day, reached by your miles and your Trailmate's together.
// It picks from the ones you haven't reached yet, and starts over once you've reached them all.
function todaysDaily() {
const key = dayKey(now());
if (!S.daily || S.daily.day !== key || !DAILY.find((d) => d.id === S.daily.id)) {
const open = DAILY.filter((d) => !S.seen[d.id]), pool = open.length ? open : DAILY;
let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
S.daily = { day: key, id: pool[h % pool.length].id };
}
return DAILY.find((d) => d.id === S.daily.id);
}
const dailyMiles = (T) => T.todayYou + T.todayThem;
function detect(T) {
const fresh = [];
const mark = (id) => { if (!S.seen[id]) { S.seen[id] = { at: now(), day: dayNumber() }; fresh.push(id); } };
// The Dec 6 pair stops: a pair already past one gets it in Postcards without a toast.
if (S.stopsV !== 1) { for (const w of WAYPOINTS) if (T.pair >= wpAt(w) && !S.seen[w.id]) S.seen[w.id] = { at: now(), day: dayNumber() }; S.stopsV = 1; save(); }
const dd = todaysDaily(); if (dailyMiles(T) >= dd.mi) { mark(dd.id); S.daily.done = true; }
for (const v of JOURNEY) if (T.pair >= v.end) mark(v.id);
for (const w of WAYPOINTS) if (T.pair >= wpAt(w)) mark(w.id);
for (const id of hiddenFound(T)) mark(id);
// Local postcards are yours alone, so they never carry a Trailmate's name.
for (const l of LOCAL) if (!S.seen[l.id] && localMiles(l.id) >= LOCAL_MILES) { S.seen[l.id] = { at: now(), day: dayNumber(), me: youName() || null, with: null }; fresh.push(l.id); }
const w = S.walk;
if (w && w.relay && !w.relay.rewarded && w.them && yourMilesSince(w.relay.since) + theirMilesSince(w.relay.since) >= 25) {
w.relay.rewarded = true; toast("You earned the relay vessel and the relay style.");
}
for (const l of S.letters) {
if (l.delivered) continue;
const f = S.friends.find((x) => x.id === l.to);
if (f && yourMilesSince(l.sentAt) >= l.required) { l.delivered = true; l.deliveredAt = now(); save(); toast(`Your letter reached ${f.name} in ${f.city}.`); }
}
const C = collective(now(), T.yourTotal);
let crossed = null;
for (const m of COLL_MILESTONES) if (C.mi >= m.mi && !S.seenColl[m.id]) { S.seenColl[m.id] = { at: now() }; crossed = m.id; }
if (crossed && S.collInit && !ui.sheet) ui.sheet = { id: "celebrate", m: crossed };
if (crossed || !S.collInit) { S.collInit = true; save(); }
if (fresh.length) { save(); const id = fresh[fresh.length - 1]; const c = cardOf(id); toast(`Postcard: ${c.card[0]}`, id); }
}
function cardOf(id) { return VESSELS.find((v) => v.id === id) || WAYPOINTS.find((w) => w.id === id) || HIDDEN.find((h) => h.id === id) || DAILY.find((d) => d.id === id) || LOCAL.find((l) => l.id === id); }
function kindOf(id) { return id.startsWith("wp-") ? "waypoint" : id.startsWith("h-") ? "found" : id.startsWith("l-") ? "local" : id.startsWith("d-") ? "daily" : "vessel"; }
const KIND_LABEL = { waypoint: "WAYPOINT", found: "FOUND", local: "LOCAL POSTCARD", daily: "TODAY'S CHECKPOINT", vessel: "VESSEL FULL" };
/* ------------------------------------------------------------------ */
/* Drawing the vessels                                                 */
/* ------------------------------------------------------------------ */
function fillBox(v, p, o = 0, s = 1) {
const lo = o + s * v.b[0], hi = o + s * v.b[1];
if (v.dir === "right") { const w = r2((hi - lo) * p); return { x: r2(lo), y: 0, w, h: 100, vb: `${r2(lo)} 0 ${w} 100` }; }
const h = r2((hi - lo) * p); const y = v.dir === "up" ? r2(hi - h) : r2(lo);
return { x: 0, y, w: 100, h, vb: `0 ${y} 100 ${h}` };
}
const nested = (f, inner) => (f.w > 0 && f.h > 0 ? `<svg x="${f.x}" y="${f.y}" width="${f.w}" height="${f.h}" viewBox="${f.vb}" overflow="hidden">${inner}</svg>` : "");
const starCache = {};
function starsOf(d) {
if (starCache[d]) return starCache[d];
const toks = d.match(/[a-zA-Z]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
let i = 0, cmd = "M", x = 0, y = 0, sx = 0, sy = 0, cur = null; const subs = [];
const num = () => parseFloat(toks[i++]);
while (i < toks.length) {
if (/^[a-zA-Z]$/.test(toks[i])) {
cmd = toks[i++];
if (cmd === "Z" || cmd === "z") { if (cur) cur.closed = true; x = sx; y = sy; continue; }
}
const rel = cmd === cmd.toLowerCase(), C = cmd.toUpperCase();
if (C === "M") { x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); sx = x; sy = y; cur = { pts: [[x, y]], closed: false }; subs.push(cur); cmd = rel ? "l" : "L"; continue; }
if (C === "L" || C === "T") { x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); }
else if (C === "H") x = (rel ? x : 0) + num();
else if (C === "V") y = (rel ? y : 0) + num();
else if (C === "Q" || C === "S") { num(); num(); x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); }
else if (C === "C") { num(); num(); num(); num(); x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); }
else if (C === "A") { num(); num(); num(); num(); num(); x = (rel ? x : 0) + num(); y = (rel ? y : 0) + num(); }
else { i++; continue; }
if (cur) cur.pts.push([x, y]);
}
let count = subs.reduce((a, s) => a + s.pts.length, 0);
const step = count > 26 ? Math.ceil(count / 26) : 1;
const lines = [], stars = {};
for (const s of subs) {
const kept = s.pts.filter((_, k) => k % step === 0 || k === s.pts.length - 1);
for (const p of kept) stars[`${r2(p[0])},${r2(p[1])}`] = [r2(p[0]), r2(p[1])];
for (let k = 1; k < kept.length; k++) lines.push([kept[k - 1], kept[k]]);
if (s.closed && kept.length > 2) lines.push([kept[kept.length - 1], kept[0]]);
}
return (starCache[d] = { stars: Object.values(stars), lines });
}
const dot = (x, y, r) => `M${r2(x - r)} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
function vesselSVG(v, p, i, size) {
const style = look(), full = p >= 1, water = v.kind === "w";
if (style === "stars") {
const { stars, lines } = starsOf(v.d);
const seed = v.id || v.d.slice(0, 24);
const score = (s) => (v.dir === "up" ? -s[1] : v.dir === "down" ? s[1] : s[0]);
const order = stars.slice().sort((a, b) => score(a) - score(b));
const n = full ? order.length : Math.round(p * order.length);
const lit = new Set(order.slice(0, n).map((s) => `${s[0]},${s[1]}`));
let dimE = "", litE = "", dimS = "", glow = "", glints = ""; const L = ["", "", "", "", "", ""];
for (const [a, b] of lines) { const seg = `M${r2(a[0])} ${r2(a[1])}L${r2(b[0])} ${r2(b[1])}`; if (lit.has(`${r2(a[0])},${r2(a[1])}`) && lit.has(`${r2(b[0])},${r2(b[1])}`)) litE += seg; else dimE += seg; }
order.forEach((s, k) => {
if (!lit.has(`${s[0]},${s[1]}`)) { dimS += dot(s[0], s[1], 1.5); return; }
L[Math.floor(rnd(seed + k) * 6)] += dot(s[0], s[1], 2.4); glow += dot(s[0], s[1], 5.5);
if (rnd(seed + "g" + k) < 0.27) {
const [x, y] = s, dur = (3.4 + rnd(seed + "d" + k) * 3.6).toFixed(1), del = (-rnd(seed + "o" + k) * 7).toFixed(1);
glints += `<path class="glint" style="animation-duration:${dur}s;animation-delay:${del}s" d="M${x} ${r2(y - 7)}L${r2(x + 1.1)} ${r2(y - 1.1)}L${r2(x + 7)} ${y}L${r2(x + 1.1)} ${r2(y + 1.1)}L${x} ${r2(y + 7)}L${r2(x - 1.1)} ${r2(y + 1.1)}L${r2(x - 7)} ${y}L${r2(x - 1.1)} ${r2(y - 1.1)}Z" fill="#FFF1CC"/>`;
}
});
const F = ["", "", ""];
for (let j = 0; j < 14; j++) {
const ang = rnd(seed + "fa" + j) * Math.PI * 2, rad = 8 + rnd(seed + "fr" + j) * 38;
F[j % 3] += dot(r2(50 + Math.cos(ang) * rad), r2(50 + Math.sin(ang) * rad), r2(0.55 + rnd(seed + "fz" + j) * 0.5));
}
return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="v-svg" aria-hidden="true" style="overflow:visible">
<circle cx="50" cy="50" r="49" fill="#0F131B" stroke="#1A202B"/>
<path d="${F[0]}" fill="#AEB6CC" class="fs1"/><path d="${F[1]}" fill="#AEB6CC" class="fs2"/><path d="${F[2]}" fill="#CFD6EA" class="fs3"/>
<g class="star-par"><path d="${dimE || "M0 0"}" fill="none" stroke="#252C3A" stroke-width="0.9"/><path d="${litE || "M0 0"}" fill="none" stroke="#B8914A" stroke-width="1.1"/>
<g class="star-flash" style="animation-delay:${(i * 0.05).toFixed(2)}s"><path d="${glow || "M0 0"}" fill="#F2C66D" fill-opacity="0.2" class="tw4"/><path d="${dimS || "M0 0"}" fill="#4A5366" class="twd"/>
${L.map((d, g) => `<path d="${d || "M0 0"}" fill="${g % 3 === 2 ? "#FFE2A3" : "#F2C66D"}" class="t${g + 1}"/>`).join("")}${glints}</g></g></svg>`;
}
if (style === "plates") {
const f = fillBox(v, Math.min(1, p));
const tint = water ? "#D5DEE6" : "#E6D3C6", hatch = water ? "url(#hatchW)" : "url(#hatchL)";
return `<svg viewBox="0 0 100 100" width="100%" height="${size}" class="v-svg" aria-hidden="true">${nested(f, `<path d="${v.d}" fill="${tint}"/><path d="${v.d}" fill="${hatch}"/>`)}<path d="${v.d}" fill="none" stroke="#1F2630" stroke-width="1.3" stroke-linejoin="round"/></svg>`;
}
if (style === "medals") {
const color = water ? "#6FA3C8" : "#E3A94B", C = 2 * Math.PI * 46;
const f = fillBox(v, Math.min(1, p), 26, 0.48);
return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="v-svg medal" style="overflow:visible;animation-delay:${(i * 0.06).toFixed(2)}s" aria-hidden="true">
${full ? `<circle cx="50" cy="50" r="58" fill="${water ? "url(#glowW)" : "url(#glowA)"}" class="glow" style="animation-delay:${((i * 0.4) % 3).toFixed(1)}s"/>` : ""}
<circle cx="50" cy="50" r="40" fill="${full ? color : "#1B1F24"}"/><circle cx="50" cy="50" r="46" fill="none" stroke="#262C33" stroke-width="4"/>
<circle cx="50" cy="50" r="46" fill="none" stroke="${color}" stroke-width="4" stroke-linecap="round" stroke-dasharray="${r2(C * Math.min(1, p))} ${r2(C)}" transform="rotate(-90 50 50)"/>
<g transform="translate(26 26) scale(0.48)"><path d="${v.d}" fill="${full ? "#111417" : "#3A414B"}"/></g>
${full ? "" : nested(f, `<g transform="translate(26 26) scale(0.48)"><path d="${v.d}" fill="${color}"/></g>`)}
<g clip-path="url(#discClip)"><g class="medal-sheen"><g class="medal-drift" style="animation-delay:${(i * 0.6).toFixed(1)}s"><rect x="-14" y="-20" width="16" height="140" fill="#FFFFFF" fill-opacity="0.16" transform="rotate(25 50 50)"/></g></g></g></svg>`;
}
const liquid = water ? "#7FB3AE" : "#D4A24C", level = r2(94 - 60 * Math.min(1, p));
return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" class="v-svg" style="overflow:visible" aria-hidden="true">
${full ? `<ellipse cx="50" cy="18" rx="34" ry="16" fill="url(#glowA)" class="glow" style="animation-delay:${((i * 0.4) % 3).toFixed(1)}s"/>` : ""}
<path d="M30 14H70Q72 14 72 16V24H28V16Q28 14 30 14Z" fill="${full ? "#D4A24C" : "#3A3026"}"/>
<path d="M34 24H66V34H34Z" fill="#241D17" stroke="#4A3D30" stroke-width="1.2"/>
<path d="${JAR}" fill="#221B15" stroke="#4A3D30" stroke-width="1.2"/>
${p > 0 ? `<g clip-path="url(#jarBody)"><g class="jar-slosh" style="animation-delay:${(i * 0.05).toFixed(2)}s"><g class="jar-idle" style="animation-delay:-${(i * 0.9).toFixed(1)}s"><g class="jar-tilt">
<rect x="-30" y="${level}" width="160" height="120" fill="${liquid}" fill-opacity="0.88"/><rect x="-30" y="${level}" width="160" height="1.6" fill="#FFF3D6" fill-opacity="0.4"/></g></g></g>
<circle cx="38" cy="90" r="1.8" fill="#FFF3D6" class="bub b1"/><circle cx="56" cy="91" r="1.3" fill="#FFF3D6" class="bub b2"/><circle cx="66" cy="89" r="1.6" fill="#FFF3D6" class="bub b3"/></g>` : ""}
<g transform="translate(28 46) scale(0.44)"><path d="${v.d}" fill="none" stroke="#E9DEC8" stroke-opacity="0.38" stroke-width="2.6"/></g>
<path d="M22 48V80" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="3" stroke-linecap="round"/></svg>`;
}
// Hidden and local postcards carry their own shape instead of filling a vessel.
function shaped(id) { return id.startsWith("h-") || id.startsWith("l-") || id.startsWith("d-"); }
const hiddenAsVessel = (h) => ({ id: h.id, name: h.name, d: h.d || DAILY_GLYPHS[h.glyph], dir: "up", b: [0, 100], kind: h.water ? "w" : "l", mi: 0 });
function darkSVG(h, size) {
return `<svg viewBox="0 0 100 100" width="${size}" height="${size}" aria-hidden="true"><path d="${h.d}" class="dark-fill"/></svg>`;
}
/* ------------------------------------------------------------------ */
/* Views                                                               */
/* ------------------------------------------------------------------ */
const STYLES = [
{ id: "jars", name: "Specimen jars", note: "Liquid that sloshes when you shake the phone.", glyph: "M8 3h8v3H8z M7 8h10a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" },
{ id: "medals", name: "Medallions", note: "Coins that flip when you shake the phone.", glyph: "M12 3a9 9 0 1 0 .01 0z M12 8a4 4 0 1 0 .01 0z" }
];
const DAYNIGHT_GLYPH = "M9 3a7 7 0 1 0 9 9 6 6 0 0 1-9-9z M18 3v3 M16.5 4.5h3";
const ICON = {
cabinet: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
together: '<circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/>',
journal: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M9 9h6M9 13h6"/>',
friends: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M3 19c1-3 3-4.5 5-4.5s4 1.5 5 4.5M11 19c1-3 3-4.5 5-4.5s4 1.5 5 4.5"/>',
gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
back: '<path d="M15 5l-7 7 7 7"/>',
shake: '<path d="M8 4h8v16H8z"/><path d="M4 8c-1.3 2.5-1.3 5.5 0 8M20 8c1.3 2.5 1.3 5.5 0 8"/>',
chev: '<path d="M6 9l6 6 6-6"/>',
nod: '<circle cx="12" cy="9.5" r="4"/><path d="M6.5 17.5c1.6 1.6 3.5 2.4 5.5 2.4s3.9-.8 5.5-2.4"/><path d="M4.2 9.5c.3-1.5 1-2.8 2-3.8M19.8 9.5c-.3-1.5-1-2.8-2-3.8"/>'
};
const icon = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name]}</svg>`;
const tabs = (active) => `<nav class="tabs">${[["cabinet", "Cabinet"], ["together", "Together"], ["journal", "Postcards"], ["friends", "Friends"]].map(([id, label]) => `<button class="tab${active === id ? " on" : ""}" data-act="go" data-to="${id}">${icon(id)}<span>${label}</span></button>`).join("")}</nav>`;
const legalLink = (href, label) => `<a href="./${href}" target="_blank" rel="noopener">${label}</a>`;
const keeperTag = () => (S.keeper ? "" : `<span class="tag">Keeper</span>`);
function viewWelcome() {
return oneTagline(`<div class="landing"><main class="page onboard landing-main"><div class="ob-art">${vesselSVGStatic()}</div>
<p class="mono accent">LIMINAL ODDITIES</p><h1 class="display">Elsewhere</h1>
<p class="landing-hero">${esc(TAGLINE)}</p>
<p class="lead">For a year, your steps and theirs fill one cabinet of journeys, from the top of the Eiffel Tower to the bottom of the sea.</p>
<p class="sub">Your Trailmate knows you by a trail name and by your steps, and that's all either of you ever learns.</p>
${"standalone" in navigator && !standalone() ? `<p class="sub small">Add Elsewhere to your Home Screen before you begin: in Safari, tap Share, then <b>Add to Home Screen</b>. The Home Screen version keeps its own walk, separate from Safari's.</p>` : ""}
<p class="sub small">No ads, no tracking cookies and no location, ever. ${legalLink("privacy.html", "Privacy")} · ${legalLink("cookies.html", "Cookies")} · ${legalLink("terms.html", "Terms")}</p>
<button class="btn primary" data-act="ob-age">Begin</button>
${ui.providers && ui.providers.length ? `<button class="link small center signin-link" data-act="go" data-to="signin">Already walking? Sign in</button>` : ""}
<button class="link small center admin-door-link" data-act="go" data-to="admindoor">Admin</button></main>${landingPhone()}</div>`);
}
// The admin door: the admin code opens the one admin account on this device. It walks only with test walkers.
function viewAdminDoor() {
return `<main class="page onboard"><button class="back" data-act="go" data-to="welcome">${icon("back", 18)}Back</button>
<h1 class="display sm">Admin</h1>
<p class="lead">The admin code opens the admin account on this device, with god mode and test walkers in Settings.</p>
<p class="sub">The admin account walks only with test walkers and never counts toward everyone's totals.</p>
<label class="field"><span>Admin code</span><input id="admincode" type="password" autocomplete="off" autocapitalize="off" spellcheck="false"></label>
<button class="btn primary" data-act="admindoor" ${ui.joining ? "disabled" : ""}>Open admin</button></main>`;
}
async function openAdminDoor(code) {
if (ui.joining || !String(code || "").trim()) return;
ui.joining = true; render();
try {
const api = await API(); const { name } = await api.adminDoor(code);
S = { ...freshState(), onboarded: true, live: true, admin: true, door: true, view: "admin", keeper: true };
S.walk = { live: true, startedAt: Date.now(), dayOffset: 0, inherited: 0, family: 0, you: name, them: null, history: [], status: "waiting" };
save(); ui.joining = false; go("cabinet");
toast("Admin is open. Make test walkers in Settings.");
await refresh();
} catch (err) {
ui.joining = false;
toast(err && err.message === "code" ? "That code didn't work." : err && err.message === "busy" ? "Too many tries for now. Try again in an hour." : "Couldn't reach Elsewhere. Try again.");
render();
}
}
// When the headline is the welcome line itself, the page says it once.
function oneTagline(html) { return html.replace(`<p class="welcome-line">${TAGLINE}</p>`, ""); }
// Wide screens show a phone beside the welcome: an example pair, so a visitor on a laptop sees what the walk looks like.
// It is a picture only, hidden from screen readers and from phones, where the welcome itself is the app.
// Landing phone: a picture of the cabinet as the app draws it, from real vessels and a real daily checkpoint.
// One shared total and one colour throughout. The marathon fills, then its real postcard arrives, every 12 seconds.
function lpVessel(id, p, cls = "") {
const v = VESSELS.find((x) => x.id === id), [y0, y1] = v.b;
return `<svg viewBox="0 0 100 100" width="52" height="52"><defs><clipPath id="lpClip-${id}"><path d="${v.d}"/></clipPath></defs>
<path d="${v.d}" fill="#E3E6EC"/><g clip-path="url(#lpClip-${id})"><rect class="lp-fill ${cls}" style="--p:${p}" x="0" y="${y0}" width="100" height="${y1 - y0}" fill="#FF5A1F"/></g>
<path d="${v.d}" fill="none" stroke="#1F2630" stroke-width="2" stroke-linejoin="round"/></svg>`;
}
function landingPhone() {
const lpN = (mi) => (Math.round(mi * 10) / 10).toFixed(1).replace(/\.0$/, "");
const pair = 27.1, next = journeyOf("kola"), daily = DAILY.find((d) => d.id === "d-golden-gate"), today = 1.2;
const bar = (pct) => `<span class="lp-bar"><i class="both" style="width:${pct}%"></i></span>`;
const lpTile = (id) => { const v = journeyOf(id), p = fillOf(v, pair);
return `<div class="lp-tile">${lpVessel(id, p, p < 1 ? "filling" : "")}<span class="lp-tname">${esc(v.name)}</span><span class="lp-mono">${p < 1 ? Math.floor(p * 100) + "%" : "FULL"}</span></div>`; };
// Two shelves, filled from the bottom up: the one filling now and the dark next on top.
const tiles = lpTile("kola") + `<div class="lp-tile"><svg viewBox="0 0 100 100" width="52" height="52"><path d="${journeyOf("olympus").d}" fill="#1F2630" opacity="0.85"/></svg><span class="lp-tname">?</span><span class="lp-mono">NEXT</span></div>`;
const below = lpTile("everest") + lpTile("challenger");
return `<aside class="landing-phone" aria-hidden="true"><div class="lp-screen">
<p class="lp-mono lp-head"><span>ELSEWHERE</span><span>DAY 12</span></p>
<div><p class="lp-total">${lpN(pair)} mi</p><p class="lp-sub">walked together</p></div>
<div class="lp-card"><p class="lp-mono lp-accent">NEXT ON THE ROAD</p><p class="lp-big">${lpN(next.end - pair)} mi until ${esc(next.phrase)}</p>${bar(Math.floor(fillOf(next, pair) * 100))}</div>
<div class="lp-card"><p class="lp-mono lp-accent">TODAY'S CHECKPOINT</p><p class="lp-big">${lpN(daily.mi - today)} mi until ${esc(daily.phrase)}</p>${bar(Math.round((today / daily.mi) * 100))}<p class="lp-mono">${esc(daily.name.toUpperCase())} · ${lpN(daily.mi)} MI TODAY, TOGETHER</p></div>
<p class="lp-mono">THE CABINET</p><div class="lp-cabinet"><div class="lp-tiles lp-shelf">${tiles}</div><div class="lp-tiles lp-shelf">${below}</div></div>
<div class="lp-postcard"><p class="lp-mono lp-accent">DAY 12 · POSTCARD</p><p class="lp-big">${esc(next.card[0])}</p><p class="lp-sub">${esc(firstSentence(next.card[1]))}</p></div>
</div></aside>`;
}
function viewUpgrade() {
return `<main class="page onboard"><div class="ob-art">${vesselSVGStatic()}</div>
<p class="mono accent">THE REAL WALK IS OPEN</p><h1 class="display sm">Your Trailmate is a real person now.</h1>
<p class="lead">Until today, everyone walked beside a simulated companion. From here on you're paired with someone real, somewhere else, who's out walking too.</p>
<p class="sub">Starting your real walk clears the practice walk on this phone. Your settings stay as they are.</p>
<button class="btn primary" data-act="joinlive" ${ui.joining ? "disabled" : ""}>${ui.joining ? "Finding your place…" : "Start my real walk"}</button></main>`;
}
function viewConnecting() {
return `<main class="page onboard"><p class="mono accent">ELSEWHERE</p>
<h1 class="display sm">${S.offline ? "Elsewhere can't reach the trail right now." : "Finding your place on the trail…"}</h1>
${S.offline ? `<p class="lead">Check your signal and try again. Nothing you've walked is lost.</p><button class="btn primary" data-act="retry">Try again</button>` : ""}</main>`;
}
function vesselSVGStatic() { const svg = vesselSVG(VESSELS[1], 0.6, 0, 160); return look() === "plates" ? `<span class="plate-card big welcome-plate">${svg}</span>` : svg; }
function viewAge() {
const b = ui.onboard.birth; const age = b ? ageOf(b) : null;
const ok = age !== null && age >= 18;
return `<main class="page onboard"><button class="back" data-act="go" data-to="${ui.onboard.name ? "name" : "welcome"}">${icon("back", 18)}Back</button>
${ui.onboard.name ? `<p class="mono accent">YOUR TRAIL NAME IS ${esc(ui.onboard.name).toUpperCase()}</p>` : ""}<h1 class="display sm">${ui.onboard.name ? "Now, a little about you." : "First, a little about you."}</h1><p class="lead">Elsewhere is for adults only. Your birth date is only used to check your age and is never shown to anyone.</p>
<label class="field"><span>Birth date</span><input type="date" id="birth" value="${esc(b || "")}" max="${dayKey(Date.now())}"></label>
<p class="warn" id="agewarn" ${age !== null && age < 18 ? "" : "hidden"}>You need to be 18 or older to walk.</p>
<label class="field"><span>Height (optional)</span>${heightSelect("height", ui.onboard.height)}</label>
<p class="sub small">Your height sets your stride, so the app can count your real steps. It stays on this phone.</p>
<p class="sub small">By starting, you confirm you're 18 or older and agree to the ${legalLink("terms.html", "Terms")} and the ${legalLink("privacy.html", "Privacy Policy")}.</p>
${LIVE && !ui.onboard.signedIn && ui.providers && ui.providers.length ? signinChoices(ok) : `<button class="btn primary" data-act="ob-start" data-age-gate ${ok && !ui.joining ? "" : "disabled"}>${ui.joining ? "Finding your Trailmate…" : LIVE ? "Start walking" : "Continue"}</button>`}</main>`;
}
/* ------------------------------------------------------------------ */
/* Trail names                                                          */
/* ------------------------------------------------------------------ */
// A walker picks one of five names, each made of a word from NAME_FIRST and one from NAME_SECOND (data.js),
// with a number on the end ("Thistle Tram 2") once the server runs short of unused two-word names.
// The server accepts exactly the names those lists can make.
// Five names nobody has, from the server; the lists alone if it can't be reached.
function loadNames() {
const z = ui.quiz;
if (z.loading) return;
z.loading = true;
API().then((api) => api.trailNameChoices()).then((n) => n.length === 5 ? n : fiveNames(), () => fiveNames())
.then((n) => { if (ui.quiz === z) { z.options = n; z.loading = false; render(); } });
}
function fiveNames() {
const pick = (L) => L[Math.floor(Math.random() * L.length)], out = new Set();
while (out.size < 5) out.add(`${pick(NAME_FIRST)} ${pick(NAME_SECOND)}`);
return [...out];
}
async function keepTrailName(name) {
if (!S.onboarded) { ui.onboard.name = name; go("age"); return; }
ui.naming = true; softRender();
try {
const api = await API(); await api.setTrailName(name); ui.quiz = null;
if (ui.pairAfterName) { ui.pairAfterName = false; await api.requestPair(); await refresh(); go("cabinet"); toast(`Your trail name is ${name}.`); }
else { await refresh(); go("settings"); toast(`Your trail name is ${name} from now on.`); }
}
catch (err) {
const m = (err && err.message) || "";
if (/trail name taken/.test(m)) { ui.quiz = null; ui.naming = false; render(); toast(`Someone just took ${name}. Here are five more.`); return; }
toast(/walking with someone/.test(m) ? "Your name can change between legs, not while you're walking with someone." : "Elsewhere couldn't save that just now. Try again.");
}
ui.naming = false; softRender();
}
function viewName() {
const z = ui.quiz || (ui.quiz = {});
if (!z.options) loadNames();
const back = ui.pairAfterName ? "cabinet" : S.onboarded ? "settings" : "welcome";
return `<main class="page onboard"><button class="back" data-act="go" data-to="${back}">${icon("back", 18)}Back</button>
<p class="mono accent">YOUR TRAIL NAME</p><h1 class="display sm">Pick the name your Trailmate will know you by.</h1>
${!z.options ? `<p class="lead">Finding names…</p>` : z.options.map((n, k) => `<button class="choice${z.pick === k ? " on" : ""}" data-act="namepick" data-id="${k}" aria-pressed="${z.pick === k}"><span class="c-title">${esc(n)}</span></button>`).join("")}
<button class="btn primary" data-act="namekeep" ${!z.options || z.pick == null || ui.naming ? "disabled" : ""}>${!z.options || z.pick == null ? "Walk as…" : `Walk as ${esc(z.options[z.pick])}`}</button></main>`;
}
/* ------------------------------------------------------------------ */
/* Signing in                                                           */
/* ------------------------------------------------------------------ */
const PROVIDER_NAMES = { apple: "Apple", google: "Google", facebook: "Facebook", email: "email" };
// A sign-in leaves the page, so the age check and agreement made just before it wait here for the walker's return.
const PENDING = "elsewhere.pending";
function keepPending() { try { localStorage.setItem(PENDING, JSON.stringify({ birth: ui.onboard.birth || "", height: ui.onboard.height || "", name: ui.onboard.name || "", at: Date.now() })); } catch (err) { /* private mode */ } }
function takePending() {
try { const p = JSON.parse(localStorage.getItem(PENDING) || "null"); localStorage.removeItem(PENDING); return p && Date.now() - p.at < 3600000 ? p : null; } catch (err) { return null; }
}
function providerButtons(gate, act = "signin") {
return (ui.providers || []).filter((p) => p !== "email").map((p) => `<button class="btn" data-act="${act}" data-id="${p}" ${gate ? "data-age-gate" : ""} ${gate === false ? "disabled" : ""}>Continue with ${PROVIDER_NAMES[p]}</button>`).join("");
}
function signinChoices(ok) {
const email = (ui.providers || []).includes("email");
return `<p class="mono sub2">KEEP YOUR WALK WITH A SIGN-IN</p>
<p class="sub small">Sign in and your walk follows you to a new phone. Elsewhere only keeps the sign-in itself, never your contacts or your posts.</p>
${providerButtons(ok)}
${email ? `<button class="btn" data-act="signin" data-id="email" data-age-gate ${ok ? "" : "disabled"}>Email me a code</button>` : ""}
<button class="btn primary" data-act="ob-start" data-age-gate ${ok && !ui.joining ? "" : "disabled"}>${ui.joining ? "Finding your Trailmate…" : "Start on this phone only"}</button>
<p class="sub small">On this phone only, there's nothing to remember, but the walk can't move to another phone unless you add a sign-in later in Settings.</p>`;
}
function viewSignin() {
const email = (ui.providers || []).includes("email"), e = ui.email || {};
return `<main class="page onboard"><button class="back" data-act="go" data-to="${route.from && route.from.name === "age" ? "age" : "welcome"}">${icon("back", 18)}Back</button>
<h1 class="display sm">${ui.pendingAgreed ? "How do you want to sign in?" : "Welcome back."}</h1>
<p class="lead">${ui.pendingAgreed ? "Your walk is kept with this sign-in, so it follows you to any phone." : "Sign in the way you did before, and your walk picks up where it left off."}</p>
${providerButtons(null)}
${email ? (e.sent ? `<label class="field"><span>The code we emailed to ${esc(e.address)}</span><input id="emailcode" inputmode="numeric" autocomplete="one-time-code" maxlength="10" value="${esc(e.code || "")}"></label>
<button class="btn primary" data-act="emailverify" ${ui.joining ? "disabled" : ""}>Sign in</button><button class="link small center" data-act="emailagain">Use a different email</button>`
: `<label class="field"><span>Email</span><input id="emailaddr" type="email" inputmode="email" autocomplete="email" value="${esc(e.address || "")}"></label>
<button class="btn" data-act="emailsend">Email me a code</button>`) : ""}
${(ui.providers || []).length ? "" : `<p class="sub">Signing in isn't open yet. Your walk is kept on this phone for now.</p>`}
<p class="sub small">${legalLink("privacy.html", "Privacy")} · ${legalLink("terms.html", "Terms")}</p></main>`;
}
async function loadProviders() {
try { const api = await API(); const list = await api.providers(); const was = (ui.providers || []).join(); ui.providers = list; if (list.join() !== was) softRender(); } catch (err) { ui.providers = []; }
}
// Back from Apple, Google or Facebook, or past the emailed code: start the walk, or pick an existing one back up.
async function afterSignIn() {
const pend = takePending(); ui.pendingAgreed = false;
if (pend) { ui.onboard.birth = pend.birth; ui.onboard.height = pend.height; ui.onboard.name = pend.name || ""; }
ui.onboard.signedIn = true;
const ok = pend && ageOf(pend.birth) >= 18;
await joinLive(!!ok);
}
async function finishSignIn() {
if (!/[?&#](code|error)=/.test(location.search + location.hash)) return;
const api = await API();
const r = await api.finishRedirect().catch((err) => ({ ok: false, error: err && err.message }));
if (!r) return;
if (!r.ok) { takePending(); toast("That sign-in didn't go through. Try again, or start on this phone."); render(); return; }
if (live() && api.signedInWith() === "phone") { toast(`Added. You can sign in with ${PROVIDER_NAMES[r.provider] || r.provider} on any phone to pick up this walk.`); ui.linked = null; render(); return; }
afterSignIn();
}
function ageOf(b) { const d = new Date(b + "T12:00:00"); if (isNaN(d)) return null; const t = new Date(); let a = t.getFullYear() - d.getFullYear(); const m = t.getMonth() - d.getMonth(); if (m < 0 || (m === 0 && t.getDate() < d.getDate())) a--; return a; }
function viewStart() {
const pick = ui.onboard.pick;
return `<main class="page onboard"><button class="back" data-act="go" data-to="age">${icon("back", 18)}Back</button>
<h1 class="display sm">How do you want to start?</h1>
<button class="choice${pick === "fresh" ? " on" : ""}" data-act="ob-pick" data-id="fresh"><span class="c-title">Start from zero</span><span class="c-sub">A new Trailmate, and both of you at mile zero. Your first postcard is about ${fmtSteps(firstPostcardSteps(JOURNEY[0].mi))} steps away, together.</span></button>
<p class="mono sub2">OR PICK UP THE NEXT LEG OF A WALK ALREADY UNDERWAY</p>
${RELAY_OFFERS.map((o) => { const next = nextTarget(o.miles); return `<button class="choice${pick === o.id ? " on" : ""}" data-act="ob-pick" data-id="${o.id}">
<span class="c-row mono"><span>DAY ${o.day} · ${fmt(o.miles, 0)} ${unit().toUpperCase()}</span><span>${fullCount(o.miles)} FULL</span></span>
<span class="c-title">${next ? esc(next.title) : "Everything is full"}</span>
<span class="c-sub">Your Trailmate would be ${o.stay}, who walks about ${fmt(o.pace, 1)} ${unit()} a day. You'd join as ${o.next}, and your relay vessel unlocks after 25 ${unit()} together.</span></button>`; }).join("")}
<button class="btn primary" data-act="ob-go" ${pick ? "" : "disabled"}>Start walking</button></main>`;
}
function nextTarget(total) {
const v = currentVessel(total);
return v ? { mi: v.end, title: `${v.name} is ${Math.floor(fillOf(v, total) * 100)}% full` } : null;
}
function heroFor(T) {
const v = currentVessel(T.pair);
if (!v) return null;
const targets = [{ mi: v.end, phrase: v.phrase, blurb: v.blurb }]
.concat(WAYPOINTS.filter((w) => w.vessel === v.id).map((w) => ({ mi: wpAt(w), phrase: w.phrase, blurb: w.card[1], name: w.name })));
const ahead = targets.filter((t) => t.mi > T.pair).sort((a, b) => a.mi - b.mi);
const prev = targets.filter((t) => t.mi <= T.pair).reduce((x, t) => Math.max(x, t.mi), v.start);
const t = ahead[0];
if (v === JOURNEY[0] && t.mi === v.end) t.blurb = `Your first postcard is about ${fmtSteps(firstPostcardSteps(t.mi - T.pair))} steps away${tog(", together")}.`;
return { ...t, id: v.id, foot: v.name, rem: t.mi - T.pair, pct: Math.max(0, Math.min(100, ((T.pair - prev) / (t.mi - prev)) * 100)), then: ahead[1] ? ahead[1].name || "the finish" : "" };
}
// The reveal: once for each Trailmate, a full-screen card that says plainly which name is yours and which is theirs.
function revealKey() {
const w = S.walk; if (!S.onboarded || !w || !w.them) return "";
if (live()) { const P = S.srv && S.srv.pair; return P ? "p" + P.id : ""; }
return "l" + (w.them.since || 0);
}
function revealCard() {
const k = revealKey(); if (!k || S.revealSeen === k) return "";
// A redraw during the reveal (a sync arriving) picks the animation up where it was instead of starting it over.
if (!ui.reveal || ui.reveal.k !== k) ui.reveal = { k, at: Date.now() };
const t = (Date.now() - ui.reveal.at) / 1000;
return `<div class="reveal${t > 4 ? " still" : ""}" style="--rt:-${t.toFixed(2)}s" role="dialog" aria-modal="true" aria-label="Your Trailmate"><div class="reveal-in">
<svg class="reveal-mark" viewBox="0 0 220 70" aria-hidden="true"><defs><clipPath id="revealWipe"><rect class="reveal-wipe" x="0" y="0" width="220" height="70"/></clipPath></defs>
<path d="M18 52 Q110 -8 202 52" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-dasharray="0.1 11" clip-path="url(#revealWipe)"/>
<circle class="reveal-dot a" cx="18" cy="52" r="11"/><circle class="reveal-dot b" cx="202" cy="52" r="11"/></svg>
<p class="mono reveal-label r1">YOU ARE</p><h1 class="display reveal-name r2">${esc(youName())}</h1>
<p class="mono reveal-label r3">YOU ARE WALKING WITH</p><h1 class="display reveal-name them r4">${esc(themName())}</h1>
<p class="reveal-line r5">From here on, your steps and theirs fill one cabinet. All either of you ever learns is a trail name and the steps.</p>
<button class="btn reveal-go r6" data-act="revealseen">Let's walk</button>
</div></div>`;
}
function viewCabinet() {
const w = S.walk, T = totals();
const tn = themName();
const hero = heroFor(T);
const full = fullCount(T.pair);
const waiting = w.status === "waiting";
const found = new Set(Object.keys(S.seen).filter((k) => k.startsWith("h-")));
const banner = w.status === "handoff" ? `<button class="card banner" data-act="go" data-to="handoff"><span class="mono accent">THE NEXT LEG</span><span>${esc(w.lastName)}'s leg of the walk is complete, and every mile is still in your cabinet. Tap to see what comes next.</span></button>`
: w.status === "holding" ? `<div class="card banner"><span class="mono">${live() ? "A QUIET WEEK" : `HOLDING ${esc(w.lastName).toUpperCase()}'S PLACE`}</span><span>We'll ask you again on day ${Math.ceil((w.holdUntil - w.startedAt) / DAY) + 1 + (w.dayOffset || 0)}.</span></div>` : "";
return `<main class="page">
<header class="top"><span class="mono">ELSEWHERE</span><span class="mono">DAY ${dayNumber()}</span><button class="iconbtn" data-act="go" data-to="settings" aria-label="Settings">${icon("gear", 20)}</button></header>
<div class="names"><p class="mono sub">${tn ? "YOU &amp; YOUR TRAILMATE" : "YOUR TRAIL NAME IS"}</p><h1 class="display">${esc(youName())}${tn ? ` &amp; ${esc(tn)}` : ""}</h1>
<p class="sub">${waiting ? (countsSolo() ? "Finding your Trailmate. Your miles are already counting." : "Finding your Trailmate. Your miles start counting once you're paired.") : `${fmt(T.pair)} ${unit()} walked together`}</p></div>
${banner}
${waiting && live() ? soloChoice() : ""}
${intro()}
${hero ? `<button class="card hero" data-act="vessel" data-id="${hero.id}"><span class="mono accent">NEXT ON THE ROAD</span>
<span class="hero-title">${fmt(hero.rem)} ${unit()} until ${esc(hero.phrase)}</span><span class="hero-blurb">${esc(hero.blurb)}</span>
<span class="bar"><span style="width:${hero.pct.toFixed(1)}%"></span></span><span class="row mono sub"><span>${esc(hero.foot.toUpperCase())}</span><span>${hero.then ? "THEN " + esc(hero.then.toUpperCase()) : ""}</span></span></button>` : ""}
<div class="card today two"><div><span class="big">${fmt(dailyMiles(T))}</span><span class="sub">${unit()}${tog()} today</span><span class="mono stepcount">${fmtSteps(stepsFor(dailyMiles(T)))} STEPS</span></div>
<div><span class="big">${fmt(T.pair)}</span><span class="sub">${unit()}${tog()}</span></div>
<button class="link small health-link" data-act="paste">Update from Apple Health</button></div>
${dailyCard(T)}
${walkNowCard()}
${collectiveCard(T)}
<div class="section-head"><h2 class="display xs">The cabinet</h2>
<div class="actions"><button class="pill" data-act="shake">${icon("shake", 16)}Shake</button><button class="pill solid" data-act="sheet" data-id="styles">Display${icon("chev", 14)}</button></div></div>
${shelf(T)}
${found.size || isAdmin() ? `<div class="section-head"><h2 class="display xs">Found along the way</h2><span class="mono sub">${found.size} FOUND</span></div>
<div class="grid style-${look()} hidden-row">${HIDDEN.map((h, i) => found.has(h.id) ? tile(hiddenAsVessel(h), 1, i + 20, true) : (isAdmin() ? `<button class="tile dark" data-act="postcard" data-id="${h.id}">${darkSVG(h, tileSize())}<span class="t-name">${esc(h.name)}</span><span class="peek mono">ADMIN PEEK</span></button>` : "")).join("")}</div>` : ""}
<p class="foot sub">Tilt your phone to move the cabinet, or shake it.${motionHint()}</p>
<div class="section-head"><h2 class="display xs">By the numbers</h2></div>
${numbersGrid(T, full, found.size, tn)}
</main>${tabs("cabinet")}`;
}
// While a walker waits for a Trailmate they choose whether their miles count yet.
function soloChoice() {
const solo = countsSolo();
return `<div class="card solo-choice"><span class="mono accent">WHILE YOU WAIT</span><p class="sub small">Your Trailmate is on the way. You can start filling the cabinet now or keep it at mile zero until you're paired.</p>
<button class="choice${solo ? " on" : ""}" data-act="solo" data-on="1"><span class="c-title">Walk on my own for now</span><span class="c-sub">Your miles start filling the cabinet today and come with you into your walk together.</span></button>
<button class="choice${solo ? "" : " on"}" data-act="solo" data-on="0"><span class="c-title">Wait for my Trailmate</span><span class="c-sub">The cabinet stays at mile zero, and the two of you start it together once you're paired.</span></button></div>`;
}
// The cabinet fills from the bottom shelf up: the vessels already full, the one filling now on top,
// and beside it the next one, dark, so what comes next stays a surprise.
function shelf(T) {
const cur = currentVessel(T.pair), ci = cur ? JOURNEY.indexOf(cur) : JOURNEY.length;
const items = JOURNEY.slice(0, Math.min(JOURNEY.length, ci + 2)).map((v, i) => i > ci
? `<div class="tile dark next" aria-label="The next vessel, still a surprise">${darkSVG(v, tileSize())}<span class="t-name">?</span><span class="t-status mono">NEXT</span></div>`
: tile(v, fillOf(v, T.pair), i));
const rows = [];
for (let k = 0; k < items.length; k += 3) rows.push(items.slice(k, k + 3).join(""));
return `<div class="cabinet">${rows.reverse().map((r) => `<div class="grid shelf-row style-${look()}">${r}</div>`).join("")}</div>
<p class="mono sub count">${fullCount(T.pair)} FULL</p>`;
}
function dailyCard(T) {
const d = todaysDaily(), got = !!S.daily.done, m = dailyMiles(T);
const pct = Math.max(0, Math.min(100, (m / d.mi) * 100));
return got ? `<button class="card daily" data-act="postcard" data-id="${d.id}"><span class="mono accent">TODAY'S CHECKPOINT</span><span class="hero-title">${alone() ? esc(d.phrase.charAt(0).toUpperCase() + d.phrase.slice(1)) : `Together, ${esc(d.phrase)}`}.</span><span class="sub small">The postcard is in your Postcards. A new checkpoint arrives tomorrow.</span></button>`
: `<div class="card daily"><span class="mono accent">TODAY'S CHECKPOINT</span><span class="hero-title">${fmt(Math.max(0, d.mi - m))} ${unit()} until ${esc(d.phrase)}</span>
<span class="bar"><span style="width:${pct.toFixed(1)}%"></span></span><span class="row mono sub"><span>${esc(d.name.toUpperCase())}</span><span>${fmt(d.mi)} ${unit().toUpperCase()} TODAY${tog(", TOGETHER")}</span></span></div>`;
}
// The card shows a window of milestones: the last two reached and the next three.
function collWindow(mi) { const k = COLL_MILESTONES.findIndex((m) => m.mi > mi), at = k < 0 ? COLL_MILESTONES.length : k; return COLL_MILESTONES.slice(Math.max(0, at - 2), at + 3); }
function collectiveCard(T) {
const C = collective(now(), T.yourTotal);
const passed = COLL_MILESTONES.filter((m) => C.mi >= m.mi), last = passed[passed.length - 1];
const next = COLL_MILESTONES.find((m) => m.mi > C.mi), p0 = last ? last.mi : 0;
const pct = next ? ((C.mi - p0) / (next.mi - p0)) * 100 : 100;
const week = last && S.seenColl[last.id] && now() - S.seenColl[last.id].at < 7 * DAY;
return `<div class="card coll"${last ? ` style="--tc:${last.color}"` : ""}>
<div class="coll-head"><span class="mono accent">EVERYONE, TOGETHER</span>${last ? `<span class="mono tierchip">${glyphSVG(last.glyph, 12)}${esc(last.name.toUpperCase())}</span>` : ""}</div>
${week ? `<p class="coll-week">${glyphSVG(last.glyph, 20)}<span><b>${esc(last.name)} week.</b> ${esc(last.line)}</span></p>` : ""}
<span class="coll-num" id="coll-steps">${fmtSteps(Math.floor(C.steps / 1e5) * 1e5)}</span><span class="sub">steps taken by everyone on Elsewhere</span>
<div class="coll-row${C.walkers > 0 ? "" : " two"}"><div><span class="big" id="coll-mi">${fmt(Math.floor(C.mi / 100) * 100)}</span><span class="sub">${unit()} together</span></div>${C.walkers > 0 ? `<div><span class="big">${fmtSteps(C.walkers)}</span><span class="sub">walking today</span></div>` : ""}<div><span class="big">${passed.length} of ${COLL_MILESTONES.length}</span><span class="sub">milestones</span></div></div>
${next ? `<span class="mono sub">NEXT: ${esc(next.name.toUpperCase())}</span><span class="bar coll-bar"><span id="coll-bar" style="width:${Math.floor(pct)}%"></span></span><span class="sub small" id="coll-left">${fmt(Math.ceil((next.mi - C.mi) / 1000) * 1000)} ${unit()} to go</span>` : `<span class="sub">Every milestone is behind us. The walk goes on.</span>`}
<div class="coll-chips">${collWindow(C.mi).map((m) => `<span class="chip${C.mi >= m.mi ? " done" : ""}">${esc(m.name)}</span>`).join("")}</div>
<p class="sub small">${live() ? "Every walker's real miles, added up, yours included." : "Your miles are in this number. In the prototype, everyone else's are simulated."}</p></div>`;
}
function updateLive() {
const el = document.getElementById("coll-steps"); if (!el) return;
const C = collective(now(), lastYour);
el.textContent = fmtSteps(C.steps);
const mi = document.getElementById("coll-mi"); if (mi) mi.textContent = fmt(C.mi);
const next = COLL_MILESTONES.find((m) => m.mi > C.mi);
const prev = COLL_MILESTONES.filter((m) => m.mi <= C.mi).pop();
const left = document.getElementById("coll-left"), bar = document.getElementById("coll-bar");
if (next && left && bar) {
const p0 = prev ? prev.mi : 0, pct = ((C.mi - p0) / (next.mi - p0)) * 100;
left.textContent = `${fmt(next.mi - C.mi)} ${unit()} to go, ${pct.toFixed(1)}% ${next.way}`;
bar.style.width = pct.toFixed(2) + "%";
}
}
function numbersGrid(T, full, foundCount, tn) {
const w = S.walk;
let pairBest = 0, walked = 0;
for (const k of new Set([...Object.keys(T.you), ...Object.keys(T.them)])) { const d = (T.you[k] || 0) + (T.them[k] || 0); pairBest = Math.max(pairBest, d); if (d > 0.05) walked++; }
const together = w.them ? Math.floor((now() - w.them.since) / DAY) + 1 : 0;
const both = T.yourTotal + T.theirTotal;
const daysHere = Math.floor((now() - w.startedAt) / DAY) + 1;
const top = together ? Math.max(1, Math.round(100 * Math.exp(-together / 45))) : 0;
const tiles = [
[fmtSteps(stepsFor(both)), `steps on this walk${tog(", together")}`],
[fmtSteps(stepsFor(dailyMiles(T))), `steps today${tog(", together")}`],
[String(dayNumber()), "days on the road"],
[String(walked), alone() ? "days walked" : "days the pair walked"],
[fmt(walked ? both / walked : 0), `${unit()} on an average walking day`],
[fmt(pairBest), `${unit()} on your best day${tog()}`],
[fmt((T.pair - (w.inherited || 0)) / daysHere), `${unit()} a day${tog(" as a pair")}`],
[together ? String(together) : "–", `days with ${tn || "your Trailmate"}`],
live() ? [fmtSteps(collective(now(), 0).everyone || 0), "walkers on Elsewhere"] : [top ? `Top ${top}%` : "–", "of pairs, for staying together this long"],
[String(Object.keys(S.seen).filter((k) => cardOf(k)).length), "postcards collected"],
[String(full), "vessels full"],
[String(foundCount), "hidden vessels found"],
[String(DAILY.filter((d) => S.seen[d.id]).length), "daily checkpoints reached"],
[fmtSteps(Math.floor(both / 0.205)), `times up the Eiffel Tower${tog(", together")}`],
[fmtSteps(stepsFor(1)), "steps in a mile at your stride"],
[both ? `1 in ${fmtSteps(Math.round(collective(now(), T.yourTotal).mi / both))}` : "–", alone() ? "of everyone's steps are yours" : "of everyone's steps are the pair's"]
];
return `<div class="numbers">${tiles.map(([n, l]) => `<div class="num"><b>${n}</b><span>${esc(l)}</span></div>`).join("")}</div>`;
}
function intro() {
const w = S.walk; if (!w.intro || now() - w.intro.at > DAY) return "";
return `<div class="card banner"><span class="mono accent">A NEW TRAILMATE</span><span>${esc(w.intro.name)} is carrying the next leg with you, starting at ${fmt(w.intro.mile, 0)} ${unit()}.</span></div>`;
}
const tileSize = () => ({ stars: 96, medals: 92, plates: 78 }[look()] || 96);
function tile(v, p, i, hidden) {
const full = p >= 1;
const status = full ? ({ jars: "SEALED", stars: "FULL", plates: "COMPLETE", medals: "EARNED" }[look()]) : `${Math.floor(p * 100)}%`;
const inner = vesselSVG(v, p, i, tileSize());
const name = `<span class="t-name">${esc(v.name)}</span>`;
const st = `<span class="t-status mono${full ? " full" + (v.kind === "w" ? " water" : "") : ""}">${status}</span>`;
const act = hidden ? `data-act="postcard" data-id="${v.id}"` : `data-act="vessel" data-id="${v.id}"`;
if (look() === "plates") return `<button class="tile plate-wrap" ${act}><span class="pin"></span><span class="plate"><span class="plate-idle" style="animation-delay:-${(i * 1.1).toFixed(1)}s"><span class="plate-card plate-rattle" style="animation-delay:${(i * 0.06).toFixed(2)}s"><span class="mono plate-no">PL. ${roman(i + 1)}</span>${inner}${name}${st}<span class="sheen"></span></span></span></span></button>`;
if (look() === "jars") return `<button class="tile jar-tile" ${act}>${inner}<span class="label">${esc(v.name.toUpperCase())}</span>${st}</button>`;
return `<button class="tile" ${act}>${inner}${name}${st}</button>`;
}
function roman(n) { let s = ""; for (const [v, r] of [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]]) while (n >= v) { s += r; n -= v; } return s; }
function motionHint() { return needsMotionPermission() && !motionOn ? ` <button class="link" data-act="motion">Turn on tilt</button>` : ""; }
function viewVessel(id) {
const v = journeyOf(id) || { ...VESSELS.find((x) => x.id === id), start: Infinity, end: Infinity }; const T = totals(); const p = fillOf(v, T.pair); const walked = p * v.mi, left = v.mi - walked;
const wps = WAYPOINTS.filter((w) => w.vessel === id).sort((a, b) => a.mi - b.mi);
const label = S.units === "km" ? v.labelKm : v.label;
return `<main class="page"><button class="back" data-act="back">${icon("back", 18)}Cabinet</button>
${JOURNEY.includes(v) ? `<p class="mono sub">VESSEL ${JOURNEY.indexOf(v) + 1}</p>` : ""}<h1 class="display">${esc(v.name)}</h1><p class="sub">${esc(label)}</p>
<div class="big-vessel style-${look()}">${look() === "plates" ? `<span class="plate-card big">${vesselSVG(v, p, 0, 200)}</span>` : vesselSVG(v, p, 0, 220)}</div>
${p < 1 ? `<p class="sub center">About ${fmtSteps(stepsFor(left))} steps to go${tog(", together")}.</p>` : ""}
<div class="stats3"><div><span class="big">${fmt(walked)}</span><span class="sub">${unit()} walked</span></div><div><span class="big">${fmt(left)}</span><span class="sub">${unit()} to go</span></div><div><span class="big">${Math.floor(p * 100)}%</span><span class="sub">full</span></div></div>
${wps.length ? `<h2 class="display xs">The road</h2><ol class="road">${wps.map((w) => { const done = T.pair >= wpAt(w); return `<li class="${done ? "done" : ""}"><span class="dotm"></span><span class="r-name">${esc(w.name)}</span><span class="mono r-tag">${done ? "PASSED" : `${fmt(wpAt(w) - T.pair)} ${unit().toUpperCase()} AWAY`}</span></li>`; }).join("")}<li class="${p >= 1 ? "done" : ""}"><span class="dotm"></span><span class="r-name">Finish</span><span class="mono r-tag">${p >= 1 ? "DONE" : fmt(left) + " " + unit().toUpperCase() + " AWAY"}</span></li></ol>` : ""}
<div class="card"><span class="mono accent">${p >= 1 ? "POSTCARD" : "WAITING AT THE FINISH"}</span>
${p >= 1 ? `<p class="pc-title">${esc(v.card[0])}</p><p class="pc-text">${esc(S.keeper ? v.card[1] : firstSentence(v.card[1]))}</p>${S.keeper ? "" : keeperNote()}` : `<p class="pc-text">${esc(v.blurb)} Your postcard arrives when the vessel is full.</p>`}</div>
</main>`;
}
function keeperNote(text = "Keepers see the full postcard.") { return `<button class="link small" data-act="sheet" data-id="keeper">${text}</button>`; }
function viewPostcard(id) {
const c = cardOf(id); const seen = S.seen[id];
const v = shaped(id) ? hiddenAsVessel(c) : VESSELS.find((x) => x.id === (c.vessel || c.id));
const kind = kindOf(id);
return `<main class="page"><button class="back" data-act="back">${icon("back", 18)}Back</button>
<div class="card postcard"><div class="pc-art style-${look()}">${look() === "plates" ? `<span class="plate-card big">${vesselSVG(v, 1, 0, 160)}</span>` : vesselSVG(v, 1, 0, 170)}</div>
<p class="mono accent">${seen ? `DAY ${seen.day} · ` : ""}${KIND_LABEL[kind]}${seen && seen.inherited ? " · BEFORE YOU JOINED" : ""}${seen ? "" : " · ADMIN PREVIEW"}</p>
<h1 class="display sm">${esc(c.card[0])}</h1><p class="pc-text lg">${esc(S.keeper ? c.card[1] : firstSentence(c.card[1]))}</p>${S.keeper ? "" : keeperNote()}</div></main>`;
}
function viewJournal() {
const items = Object.entries(S.seen).filter(([id]) => cardOf(id)).sort((a, b) => b[1].at - a[1].at);
const unreached = isAdmin() ? [...VESSELS, ...WAYPOINTS, ...HIDDEN, ...DAILY, ...LOCAL].filter((c) => !S.seen[c.id]) : [];
return `<main class="page"><header class="top"><span class="mono">JOURNAL</span><span class="mono">${items.length} POSTCARDS</span></header>
<h1 class="display">Postcards</h1>
<button class="link small" data-act="go" data-to="settings">${S.here ? `Walking in ${esc(S.here.name)}` : "Traveling? Local postcards come from the city you're walking in"}</button>
${items.length ? `<ul class="journal">${items.map(([id, s]) => { const c = cardOf(id); const k = kindOf(id); const v = shaped(id) ? hiddenAsVessel(c) : VESSELS.find((x) => x.id === (c.vessel || c.id));
return `<li><button data-act="postcard" data-id="${id}"><svg viewBox="0 0 100 100" width="40" height="40" aria-hidden="true"><path d="${v.d}" fill="${v.kind === "w" ? "var(--water)" : "var(--accent)"}"/></svg>
<span class="j-body"><span class="mono sub">DAY ${s.day} · ${k === "found" ? "FOUND TOGETHER" : KIND_LABEL[k]}${s.inherited ? " · BEFORE YOU JOINED" : ""}</span><span class="j-title">${esc(c.card[0])}</span></span></button></li>`; }).join("")}</ul>`
: `<p class="sub">Your first postcard arrives at the top of the Eiffel Tower, about a thousand feet from here.</p>`}
${unreached.length ? `<h2 class="display xs">Not reached yet</h2><ul class="journal">${unreached.map((c) => { const v = shaped(c.id) ? hiddenAsVessel(c) : VESSELS.find((x) => x.id === (c.vessel || c.id));
return `<li><button data-act="postcard" data-id="${c.id}"><svg viewBox="0 0 100 100" width="40" height="40" aria-hidden="true"><path d="${v.d}" fill="var(--line)"/></svg>
<span class="j-body"><span class="mono sub">ADMIN PREVIEW · ${kindOf(c.id) === "found" ? "HIDDEN" : KIND_LABEL[kindOf(c.id)]}</span><span class="j-title">${esc(c.card[0])}</span></span></button></li>`; }).join("")}</ul>` : ""}
</main>${tabs("journal")}`;
}
/* Walk now: pair instantly with your Trailmate if they're out, else a stranger who is walking,
else a walk someone recorded and shared. A shared walk is always labeled as a recording. */
// Walk now is parked (Charlie, Dec 4): a live walk with someone at the same moment brings the other person
// closer than Elsewhere wants for now. It's off everywhere, previews included. The code and the server
// functions stay so it can come back; see docs/DECISIONS.md. Pair nods are separate and stay on.
const WALK_NOW = false;
// With a real account the walk runs on the server: real people, real nods. Without one it's the simulation.
const srvWalk = () => WALK_NOW && live();
const NOD_LIMIT = 5;
const RECORDED = [
{ id: "r1", name: "Heron", when: "on a Tuesday at 6:40 a.m.", mins: 32, pace: 104, nods: [450, 1900, 3100] },
{ id: "r2", name: "Halo", when: "on a Sunday at 9:15 p.m.", mins: 24, pace: 96, nods: [700, 2000] },
{ id: "r3", name: "Sorrel", when: "on a Friday at 12:05 p.m.", mins: 41, pace: 110, nods: [300, 2600, 4200] }
];
const todayNods = () => S.nodLog.filter((n) => dayKey(n.at) === dayKey(now()));
const nodsLeft = () => Math.max(0, NOD_LIMIT - (live() ? S.sentToday || 0 : todayNods().filter((n) => n.from === "you").length));
function logNod(from, name, extra = {}) { S.nodLog.push({ from, name, at: now(), ...extra }); if (S.nodLog.length > 300) S.nodLog = S.nodLog.slice(-300); save(); }
const nodsInWalk = (from) => (S.liveWalk ? S.nodLog.filter((n) => n.walk === S.liveWalk.startedAt && n.from === from).length : 0);
const dots = (n) => `<span class="ndots">${Array.from({ length: NOD_LIMIT }, (_, k) => `<i${k < n ? ' class="on"' : ""}></i>`).join("")}</span>`;
function ago(t) { const m = Math.max(0, Math.round((now() - t) / 60000)); return m < 1 ? "JUST NOW" : m < 60 ? `${m} MIN AGO` : m < 1440 ? `${Math.round(m / 60)} HR AGO` : `${Math.round(m / 1440)} D AGO`; }
function walkingNow() {
const d = new Date(now()), h = d.getHours() + d.getMinutes() / 60;
const act = Math.max(0.15, Math.sin(Math.PI * Math.max(0, Math.min(1, (h - 5) / 18))));
return Math.round(collective(now(), 0).walkers * 0.035 * act + 7);
}
function pickPartner() {
const w = S.walk, h = new Date(now()).getHours(), out = h >= 6 && h < 23, r = Math.random();
let kind = S.admin && S.walkPreview ? S.walkPreview : w.them && out && r < 0.3 ? "elsewhere" : out && r < 0.85 ? "stranger" : "recorded";
if (kind === "elsewhere" && !w.them) kind = "stranger";
if (kind === "recorded") { const rec = RECORDED[Math.floor(Math.random() * RECORDED.length)]; return { kind, name: rec.name, rec: rec.id, pace: rec.pace, theirSteps: 0 }; }
if (kind === "elsewhere") return { kind, name: themName(), pace: 95 + Math.random() * 20, theirSteps: Math.round(300 + Math.random() * 1200) };
const pool = FAMILIES.filter((_, i) => i !== w.family).flat();
return { kind, name: pool[Math.floor(Math.random() * pool.length)], pace: 92 + Math.random() * 24, theirSteps: Math.round(Math.random() * 350) };
}
/* Walk now on the server. The app counts steps on the phone and sends the total every few seconds; the reply
   says who you're paired with, their steps and how many nods they've sent. Nobody out and no shared walk means
   you keep walking and are paired the moment someone else starts. */
let walkBusy = false;
const walkErr = (err) => String((err && err.message) || err || "");
async function walkNowOpen() {
const L = S.liveWalk; if (!L || !L.srv) return;
walkBusy = true;
try { const api = await API(); applyWalkView(await api.walkNowStart()); if (S.liveWalk && !S.liveWalk.kind) await walkWithRecording(api); }
catch (err) { S.liveWalk = null; releaseWake(); save(); toast(/too many walks/.test(walkErr(err)) ? "That's a lot of walks in an hour. Try again in a little while." : "Elsewhere couldn't start a walk just now. Try again in a moment."); go("together"); }
finally { walkBusy = false; }
}
async function walkWithRecording(api) {
const L = S.liveWalk; if (!L) return;
let r = null; try { r = await api.walkNowRecorded(); } catch (err) { /* walk on without one */ }
if (!S.liveWalk) return;
if (r && Array.isArray(r.trace) && r.trace.length) { Object.assign(L, { kind: "recorded", name: r.name, rec: r, recAt: Date.now(), pairedAt: Date.now(), theirSteps: 0, recNodsDone: 0, recEnded: false }); }
else { Object.assign(L, { kind: "waiting", name: null, rec: null, pairedAt: Date.now(), theirSteps: 0 }); }
save(); if (route.name === "walk") render();
}
// Steps on a recorded walk at a moment: the trace holds the running total at the end of each minute.
function recStepsAt(rec, ms) {
const m = ms / 60000, tr = rec.trace, i = Math.floor(m);
if (i >= tr.length) return rec.steps || tr[tr.length - 1];
const from = i === 0 ? 0 : tr[i - 1];
return from + (tr[i] - from) * (m - i);
}
function applyWalkView(v) {
const L = S.liveWalk; if (!L || !v) return;
if (v.walk == null) { if (L.walkId) { S.liveWalk = null; releaseWake(); save(); toast("This walk ended on another screen."); go("together"); } return; }
L.walkId = v.walk; L.out = Number(v.out) || 0;
if (typeof v.sent_today === "number") S.sentToday = v.sent_today;
const m = v.match;
if (m && !m.ended_at) {
if (m.id !== L.matchId) {
Object.assign(L, { matchId: m.id, kind: m.kind, name: m.name, pairedAt: Date.now(), theirSteps: Number(m.their_steps) || 0, theirNodsSeen: Number(m.their_nods) || 0, rec: null, gone: null });
save(); if (route.name === "walk") render();
showNodIn(m.kind === "elsewhere" ? `${m.name}, your Trailmate, is out walking too.` : `You're walking with ${m.name} now.`);
return;
}
L.theirSteps = Number(m.their_steps) || L.theirSteps;
const theirs = Number(m.their_nods) || 0;
while (L.theirNodsSeen < theirs) { L.theirNodsSeen++; incomingNod(`${L.name} nodded at you.`, L.kind === "elsewhere", L.startedAt); }
return;
}
if (m && m.ended_at && m.id === L.matchId) {
// They stopped, or their phone went quiet. Keep walking and look for whoever's out next.
L.gone = L.name; L.matchId = null; L.kind = "waiting"; L.name = null; L.theirSteps = 0;
save(); if (route.name === "walk") render();
walkBusy = true;
API().then(async (api) => { applyWalkView(await api.walkNowRematch()); if (S.liveWalk && S.liveWalk.kind === "waiting") await walkWithRecording(api); }).catch(() => {}).finally(() => { walkBusy = false; });
}
}
function srvWalkLoop(L) {
const t = Date.now(), dt = Math.min(5, Math.max(0, (t - L.lastT) / 1000)); L.lastT = t;
// Reopened mid-search (the app was closed before anyone was found): look again.
if (!L.kind && !walkBusy && t - L.startedAt > 15000) { L.startedAt = t; walkNowOpen(); return; }
if (L.src === "pending" && t - L.startedAt > 2500) L.src = motionSeen && !(S.admin && S.simSteps) ? "motion" : "sim";
if (L.src === "sim") L.mySteps += (100 / 60) * dt * (0.8 + Math.random() * 0.4);
if (L.kind === "recorded" && L.rec) {
const total = L.rec.steps || L.rec.trace[L.rec.trace.length - 1];
L.theirSteps = Math.min(total, recStepsAt(L.rec, t - L.recAt));
const nods = L.rec.nods || [];
while (L.recNodsDone < nods.length && L.theirSteps >= nods[L.recNodsDone]) { const at = nods[L.recNodsDone]; L.recNodsDone++; incomingNod(`${L.name} left a nod on this walk at ${fmtSteps(at)} steps.`, false, L.startedAt); }
if (!L.recEnded && L.theirSteps >= total) { L.recEnded = true; if (route.name === "walk") render(); }
}
if (!walkBusy && t >= L.nextBeat && L.kind) {
L.nextBeat = t + 8000; walkBusy = true;
API().then(async (api) => applyWalkView(await api.walkNowBeat(L.mySteps))).catch(() => { /* next beat */ }).finally(() => { walkBusy = false; });
}
if (t - lastWalkSave > 5000) { lastWalkSave = t; save(); }
updateWalkDOM();
}
async function srvNod(L) {
try {
const api = await API();
applyWalkView(await api.walkNowNod(L.kind === "recorded" && L.rec ? L.rec.id : null));
} catch (err) {
const e = walkErr(err);
toast(/five nods/.test(e) ? "That's all your nods for today." : /nobody to nod/.test(e) ? `${L.name || "They"} just stopped walking, so that nod didn't go.` : "Your nod didn't go through. Try again in a moment.");
S.nodLog.pop(); save(); if (route.name === "walk") { route.keepScroll = true; render(); route.keepScroll = false; }
}
}
async function loadWalkStatus() {
if (!srvWalk()) return;
try { const api = await API(); const st = await api.walkNowStatus(); S.walkOut = Number(st.out) || 0; S.nodsBack = Number(st.nods_back) || 0; } catch (err) { /* keep the last count */ }
}
let wakeLock = null;
async function requestWake() { try { if ("wakeLock" in navigator) wakeLock = await navigator.wakeLock.request("screen"); } catch (err) { /* not offered */ } }
function releaseWake() { try { if (wakeLock) wakeLock.release(); } catch (err) { /* already gone */ } wakeLock = null; }
function startLiveWalk() {
const t = Date.now();
if (srvWalk()) {
S.liveWalk = { srv: true, kind: null, name: null, startedAt: t, pairedAt: t, mySteps: 0, theirSteps: 0, src: "pending", lastT: t, shown: true,
matchId: null, theirNodsSeen: 0, rec: null, recAt: 0, recNodsDone: 0, recEnded: false, out: S.walkOut || 0, gone: null, nextBeat: t + 8000 };
save(); requestWake(); go("walk"); walkNowOpen(); return;
}
S.liveWalk = { ...pickPartner(), startedAt: t, pairedAt: t + 1500, mySteps: 0, src: "pending", lastT: t, shown: false,
nextNod: t + 1500 + (35 + Math.random() * 45) * 1000, nodBackAt: 0, theirWalkNods: 0, recNodsDone: 0, recEnded: false };
save(); requestWake(); go("walk");
}
function incomingNod(text, pair, walkId) {
const L = S.liveWalk;
logNod("them", L ? L.name : themName(), { pair, walk: walkId || null });
showNodIn(text);
if (["walk", "together"].includes(route.name)) { route.keepScroll = true; render(); route.keepScroll = false; }
}
function showNodIn(text) {
const el = document.createElement("div"); el.className = "nodin"; el.setAttribute("role", "status");
el.innerHTML = `${icon("nod", 22)}<span>${esc(text)}</span>`;
document.body.appendChild(el); setTimeout(() => el.remove(), 3700);
try { if (navigator.vibrate) navigator.vibrate([20, 70, 20]); } catch (err) { /* no haptics */ }
}
let lastWalkSave = 0;
function walkLoop() {
const L = S.liveWalk; if (!L || !WALK_NOW) return;
if (L.srv) return srvWalkLoop(L);
const t = Date.now(), dt = Math.min(5, Math.max(0, (t - L.lastT) / 1000)); L.lastT = t;
if (t < L.pairedAt) return;
if (!L.shown) { L.shown = true; save(); if (route.name === "walk") render(); return; }
if (L.src === "pending" && t - L.pairedAt > 2500) { L.src = motionSeen && !(S.admin && S.simSteps) ? "motion" : "sim"; }
if (L.src === "sim") L.mySteps += (100 / 60) * dt * (0.8 + Math.random() * 0.4);
if (L.kind === "recorded") {
const rec = RECORDED.find((x) => x.id === L.rec), total = rec.pace * rec.mins;
L.theirSteps = Math.min(total, (rec.pace * (t - L.pairedAt)) / 60000);
while (L.recNodsDone < rec.nods.length && L.theirSteps >= rec.nods[L.recNodsDone]) { const at = rec.nods[L.recNodsDone]; L.recNodsDone++; incomingNod(`${L.name} left a nod on this walk at ${fmtSteps(at)} steps.`, false, L.startedAt); }
if (!L.recEnded && L.theirSteps >= total) { L.recEnded = true; if (route.name === "walk") render(); }
} else {
L.theirSteps += (L.pace / 60) * dt * (0.85 + Math.random() * 0.3);
const due = (L.nodBackAt && t >= L.nodBackAt) || t >= L.nextNod;
const theirToday = todayNods().filter((n) => n.from === "them" && n.name === L.name).length;
if (due && L.theirWalkNods < 3 && theirToday < NOD_LIMIT) {
L.nodBackAt = 0; L.theirWalkNods++; L.nextNod = t + (90 + Math.random() * 150) * 1000;
incomingNod(`${L.name} nodded at you.`, L.kind === "elsewhere", L.startedAt);
} else if (due) { L.nodBackAt = 0; L.nextNod = t + 600000; }
}
if (t - lastWalkSave > 5000) { lastWalkSave = t; save(); }
updateWalkDOM();
}
function updateWalkDOM() {
const L = S.liveWalk; if (!L || route.name !== "walk") return;
const me = document.getElementById("my-steps"); if (!me) return;
const my = Math.round(L.mySteps), th = Math.round(L.theirSteps);
me.textContent = fmtSteps(my);
document.getElementById("their-steps").textContent = fmtSteps(th);
const secs = Math.max(0, Math.floor((Date.now() - L.pairedAt) / 1000));
document.getElementById("walk-clock").textContent = `${Math.floor(secs / 60)}:${pad(secs % 60)}`;
const src = document.getElementById("walk-src");
if (src) src.textContent = L.src === "motion" ? "Counting your steps with your phone's motion sensor. Keep the screen on." : L.src === "sim" ? "Your steps are simulated in this prototype. The App Store version counts them with the phone in your pocket." : "Starting your step counter.";
const path = document.getElementById("trail"); if (!path || !path.getTotalLength) return;
const scale = Math.max(2000, Math.ceil((Math.max(my, th) + 300) / 1000) * 1000), len = path.getTotalLength();
for (const [id, v] of [["me-dot", my], ["them-dot", th]]) { const pt = path.getPointAtLength((len * Math.min(1, v / scale))); const el = document.getElementById(id); if (el) el.style.transform = `translate(${pt.x.toFixed(1)}px, ${pt.y.toFixed(1)}px)`; }
const end = document.getElementById("trail-end"); if (end) end.textContent = `${fmtSteps(scale)} STEPS`;
}
function endLiveWalk() {
const L = S.liveWalk; if (!L) return;
const steps = Math.round(L.mySteps), mins = Math.max(1, Math.round((Date.now() - (L.srv ? L.startedAt : L.pairedAt)) / 60000));
if (steps > 0) logMiles(milesFor(steps));
if (L.srv) API().then((api) => api.walkNowEnd(steps)).catch(() => { /* the server closes a quiet walk on its own */ });
S.walks.push({ at: now(), name: L.name || L.gone || null, kind: L.kind, steps, theirs: Math.round(L.theirSteps), mins, sent: nodsInWalk("you"), got: nodsInWalk("them"), left: false, walkId: L.srv ? L.walkId || null : undefined });
if (S.walks.length > 100) S.walks = S.walks.slice(-100);
S.liveWalk = null; releaseWake(); save(); go("walkdone");
}
function tagLabel() { return TAGLINE.replace(/[.!]$/, "").toUpperCase(); }
function walkNowCard() {
if (!WALK_NOW) return "";
if (S.liveWalk) return `<button class="card walknow" data-act="go" data-to="walk"><span class="mono accent"><i class="livedot"></i>WALK IN PROGRESS</span><span class="wn-title">${S.liveWalk.name ? `You're walking with ${esc(S.liveWalk.name)}.` : "You're out walking."}</span><span class="sub">Tap to go back to your walk.</span></button>`;
const outNow = srvWalk() ? S.walkOut || 0 : walkingNow();
if (srvWalk()) return `<div class="card walknow"><span class="mono accent">${esc(tagLabel())}</span><span class="wn-title">Take a walk with someone, right now.</span>
<span class="sub">${outNow ? `<b>${outNow}</b> ${outNow === 1 ? "person is" : "people are"} out walking right now. ` : ""}Start a walk and you're paired with your Trailmate if they're out, or someone else who is. If nobody is, you walk with a walk someone shared, until someone starts.</span>
<button class="btn primary" data-act="walknow">${icon("nod", 20)}Walk now</button></div>`;
return `<div class="card walknow"><span class="mono accent">${esc(tagLabel())}</span><span class="wn-title">Take a walk with someone, right now.</span>
<span class="sub"><b>${walkingNow()}</b> people are out walking. Tap and you'll be paired in seconds, live with someone who's out, or with a walk someone shared for company when nobody is.</span>
<button class="btn primary" data-act="walknow">${icon("nod", 20)}Walk now</button></div>`;
}
function viewWalk() {
const L = S.liveWalk; if (!L) return viewCabinet();
if (L.srv ? !L.kind : Date.now() < L.pairedAt) return `<main class="page walkpage"><div class="finding"><span class="pulse" aria-hidden="true"></span><p class="mono accent">WALK NOW</p><h1 class="display sm">Finding someone to walk with.</h1>${L.srv ? "" : `<p class="sub">${walkingNow()} people are out walking right now.</p>`}</div></main>`;
if (L.kind === "waiting") return viewWalkWaiting(L);
const rec = L.kind === "recorded" ? (L.srv ? { when: L.rec.when, total: L.rec.steps || L.rec.trace[L.rec.trace.length - 1] } : RECORDED.find((x) => x.id === L.rec)) : null;
const left = nodsLeft();
const intro = L.kind === "elsewhere" ? `${esc(L.name)}, your Trailmate, is out walking right now, so you're walking together.`
: L.kind === "stranger" ? `${esc(L.name)} just started a walk too. You'll walk together until one of you stops, and you won't be paired again after that.`
: `Nobody else is out this minute, so you're walking with a walk ${esc(L.name)} recorded ${rec.when} and shared for company.`;
return `<main class="page walkpage">
<div class="walk-top">${rec ? `<span class="mono rec-tag">RECORDED WALK</span>` : `<span class="mono live-tag"><i class="livedot"></i>LIVE</span>`}<span class="mono sub" id="walk-clock">0:00</span><button class="link small" data-act="endwalk">End walk</button></div>
<h1 class="display sm">Walking with ${esc(L.name)}</h1><p class="sub">${intro}</p>
${L.gone ? `<p class="sub small">${esc(L.gone)} stopped walking.</p>` : ""}
${rec && L.recEnded ? `<p class="rec-end">${esc(L.name)}'s walk ended at ${fmtSteps(rec.total || rec.pace * rec.mins)} steps. Keep going as long as you like.</p>` : ""}
<div class="walk-nums"><div><span class="big" id="my-steps">${fmtSteps(Math.round(L.mySteps))}</span><span class="sub">your steps</span></div><div><span class="big" id="their-steps">${fmtSteps(Math.round(L.theirSteps))}</span><span class="sub">${esc(L.name)}'s steps</span></div></div>
<svg class="trail" viewBox="0 0 320 100" aria-hidden="true"><path id="trail" d="M14 72C58 20 104 20 140 54S214 94 258 54S298 22 306 30" fill="none" stroke="var(--line)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 8"/>
<text x="306" y="16" text-anchor="end" class="trail-label" id="trail-end">2,000 STEPS</text><circle id="them-dot" cx="0" cy="0" r="8" fill="var(--water)"/><circle id="me-dot" cx="0" cy="0" r="8" fill="var(--accent)"/></svg>
<p class="sub small center" id="walk-src">Starting your step counter.</p>
<button class="nod-btn" data-act="nod" ${left ? "" : "disabled"}>${icon("nod", 34)}<span>Nod</span></button>
<p class="sub small center">${left ? `${left} of ${NOD_LIMIT} nods left today` : "You've sent today's five nods. They refill tomorrow."}</p>
<div class="card"><span class="mono sub">NODS ON THIS WALK</span>
<div class="nodrow"><span>You to ${esc(L.name)}</span>${dots(nodsInWalk("you"))}</div>
<div class="nodrow"><span>${esc(L.name)} to you</span>${dots(nodsInWalk("them"))}</div>
<p class="sub small">${rec ? `${esc(L.name)} left these nods along the route. If you nod back, the nods find their way to ${esc(L.name)}.` : "A nod is the only thing either of you can send. It says you're out here too."}</p></div>
</main>`;
}
// Out walking with nobody yet: no live walker and no shared walk. The walk counts anyway, and the next
// person who starts is paired with you.
function viewWalkWaiting(L) {
return `<main class="page walkpage">
<div class="walk-top"><span class="mono live-tag"><i class="livedot"></i>LIVE</span><span class="mono sub" id="walk-clock">0:00</span><button class="link small" data-act="endwalk">End walk</button></div>
<h1 class="display sm">${L.gone ? `${esc(L.gone)} stopped walking.` : "You're the first one out."}</h1>
<p class="sub">Nobody else is walking this minute. Keep going: the moment someone starts, you'll walk together, and your steps count either way.</p>
<div class="walk-nums"><div><span class="big" id="my-steps">${fmtSteps(Math.round(L.mySteps))}</span><span class="sub">your steps</span></div><div><span class="big" id="their-steps">0</span><span class="sub">waiting for someone</span></div></div>
<svg class="trail" viewBox="0 0 320 100" aria-hidden="true"><path id="trail" d="M14 72C58 20 104 20 140 54S214 94 258 54S298 22 306 30" fill="none" stroke="var(--line)" stroke-width="3" stroke-linecap="round" stroke-dasharray="1 8"/>
<text x="306" y="16" text-anchor="end" class="trail-label" id="trail-end">2,000 STEPS</text><circle id="them-dot" cx="0" cy="0" r="8" fill="var(--water)" opacity="0"/><circle id="me-dot" cx="0" cy="0" r="8" fill="var(--accent)"/></svg>
<p class="sub small center" id="walk-src">Starting your step counter.</p></main>`;
}
function viewWalkDone() {
const w = S.walks[S.walks.length - 1]; if (!w) return viewCabinet();
const head = !w.name ? `You walked for ${w.mins} ${w.mins === 1 ? "minute" : "minutes"}.` : w.kind === "recorded" ? `You walked ${w.mins} ${w.mins === 1 ? "minute" : "minutes"} with ${esc(w.name)}'s recorded walk.` : `You and ${esc(w.name)} walked together for ${w.mins} ${w.mins === 1 ? "minute" : "minutes"}.`;
return `<main class="page walkpage"><p class="mono accent">WALK DONE</p><h1 class="display sm">${head}</h1>
<div class="stats3"><div><span class="big">${fmtSteps(w.steps)}</span><span class="sub">your steps</span></div><div><span class="big">${fmtSteps(w.theirs)}</span><span class="sub">${esc(w.name)}'s steps</span></div><div><span class="big">${w.sent} / ${w.got}</span><span class="sub">nods sent and received</span></div></div>
<p class="sub">${w.steps ? `Your ${fmt(milesFor(w.steps), 2)} ${unit()} went into the cabinet.` : "No steps counted on this one."}</p>
<div class="card"><label class="switch"><input type="checkbox" id="leftbehind" ${w.left ? "checked" : ""}><span>Share this walk. When someone starts a walk and nobody else is out, they can walk with yours, and any nods they send come back to you.</span></label></div>
<button class="btn primary" data-act="go" data-to="cabinet">Back to the cabinet</button></main>`;
}
function nodsCard(tn) {
if (!tn) return "";
const today = todayNods().filter((n) => n.pair);
const sent = today.filter((n) => n.from === "you").length, got = today.filter((n) => n.from === "them").length;
const recent = S.nodLog.filter((n) => n.pair).slice(-6).reverse();
return `<div class="card"><span class="mono accent">NODS</span><p>A nod tells ${esc(tn)} you're out here too. It's the only thing either of you can send, and each of you gets five a day.</p>
<div class="nodrow"><span>You to ${esc(tn)} today</span>${dots(sent)}</div><div class="nodrow"><span>${esc(tn)} to you today</span>${dots(got)}</div>
<button class="btn primary" data-act="nodpair" ${nodsLeft() ? "" : "disabled"}>${icon("nod", 20)}Nod at ${esc(tn)}</button>
${recent.length ? `<ul class="nodlog">${recent.map((n) => `<li><span>${n.from === "you" ? `You nodded at ${esc(tn)}` : `${esc(tn)} nodded at you`}${n.walk ? " on a walk" : ""}</span><span class="mono sub">${ago(n.at)}</span></li>`).join("")}</ul>` : ""}</div>`;
}
function viewTogether() {
const w = S.walk, T = totals(), tn = themName();
const days = Object.keys({ ...T.you, ...T.them });
let best = 0, mirror = 0;
for (const k of days) { const a = T.you[k] || 0, b = T.them[k] || 0; best = Math.max(best, a + b); if (a >= 0.5 && b >= 0.5 && Math.abs(a - b) < 0.005) mirror++; }
const foundCount = Object.keys(S.seen).filter((k) => k.startsWith("h-")).length;
const d = dayNumber(); const months = (d - 1) / 30;
const rings = [0, 1, 2, 3, 4].map((k) => { const r = 14 + k * 9; if (k < Math.floor(months)) return `<circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent)" stroke-width="2"/>`; if (k === Math.floor(months)) { const f = months - Math.floor(months); const C = 2 * Math.PI * r; return `<circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--line)" stroke-width="2" stroke-dasharray="2 5"/><circle cx="50" cy="50" r="${r}" fill="none" stroke="var(--accent)" stroke-width="2" stroke-dasharray="${r2(C * f)} ${r2(C)}" transform="rotate(-90 50 50)" stroke-linecap="round"/>`; } return ""; }).join("");
const togetherDays = w.them ? Math.floor((now() - w.them.since) / DAY) + 1 : 0;
return `<main class="page"><header class="top"><span class="mono">TOGETHER</span><span class="mono">DAY ${d}</span></header>
<div class="names row-names"><svg width="88" height="88" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="4" fill="var(--accent)"/>${rings}</svg>
<div><p class="mono sub">${tn ? "YOU &amp; YOUR TRAILMATE" : "YOUR TRAIL NAME IS"}</p><h1 class="display sm">${esc(youName())}${tn ? ` &amp; ${esc(tn)}` : ""}</h1><p class="sub">${tn ? `Two Trailmates, ${togetherDays} ${togetherDays === 1 ? "day" : "days"} on the road together. A ring grows every month you keep walking.` : "Waiting for a Trailmate."}</p></div></div>
${walkNowCard()}
${nodsCard(tn)}
${w.status === "alone" ? `<div class="card"><span class="mono accent">WALKING WITH EVERYONE</span><p>Your miles keep filling your cabinet and the community total.</p><button class="btn primary" data-act="welcome">Welcome a new walker</button></div>` : ""}
<div class="card"><span class="mono sub">AT DAY 100</span><p>${tn && togetherDays >= 100 ? "Your names grew longer. Only pairs who stay together this long ever see them." : "Your names grow longer, and only pairs who stay together that long ever see the longer names."}</p></div>
<h2 class="display xs">${alone() ? "Your miles so far" : "Only the two of you"}</h2>
<div class="stats2"><div><span class="big">${fmt(T.pair)}</span><span class="sub">${unit()} walked${tog()}</span></div>
<div><span class="big">${fmt(best)}</span><span class="sub">${unit()} on your best day${tog()}</span></div>
${alone() ? "" : `<div><span class="big">${mirror}</span><span class="sub">mirror ${mirror === 1 ? "day" : "days"}, when you both walked the same distance</span></div>`}
<div><span class="big">${foundCount}</span><span class="sub">hidden vessels found</span></div></div>
<div class="card"><span class="mono water">REST</span><p>${S.resting ? `You're resting. ${esc(tn || "Your Trailmate")} sees that you're resting and nothing else. Come back whenever you're ready.` : `Sick, sore or just tired? Mark yourself resting. ${esc(tn || "Your Trailmate")} sees that you're resting, nothing drains, and there are no streaks to lose.`}</p>
<button class="btn" data-act="rest">${S.resting ? "I'm walking again" : "Rest for a while"}</button></div>
${tn ? `<button class="link small finish-link" data-act="sheet" data-id="finish">Finish your leg of the walk</button>` : ""}
</main>${tabs("together")}`;
}
function viewHandoff() {
const w = S.walk;
return `<main class="page"><button class="back" data-act="go" data-to="cabinet">${icon("back", 18)}Cabinet</button>
<p class="mono sub">DAY ${dayNumber()} · ${fmt(totals().pair, 0)} ${unit().toUpperCase()}</p>
<h1 class="display">${esc(w.lastName)}'s leg of the walk is complete.</h1>
<p class="lead">Every mile ${esc(w.lastName)} walked is still in your cabinet, and every postcard you earned together stays in Postcards. Nothing you walked together goes anywhere.</p>
${w.parting ? `<div class="card"><span class="mono accent">A LINE FROM ${esc(w.lastName).toUpperCase()}</span><p class="quote">“${esc(w.parting)}”</p></div>` : ""}
<h2 class="display xs">Who walks the next leg is up to you</h2>
<button class="choice on" data-act="welcome"><span class="c-title">Welcome a new walker</span><span class="c-sub">${live() ? "Someone new carries the next leg with you: a walker who's already waiting, or the next one to join." : "Someone new carries the next leg with you, starting today."}</span></button>
${live() ? `<button class="choice" data-act="hold"><span class="c-title">Take a week before anyone new joins</span><span class="c-sub">Your cabinet stays exactly as it is, and in seven days we'll ask you again.</span></button>`
: `<button class="choice" data-act="hold"><span class="c-title">Hold their place for a week</span><span class="c-sub">If ${esc(w.lastName)} comes back, you carry on together as if nothing changed.</span></button>`}
<button class="choice" data-act="alone"><span class="c-title">Walk with everyone for a while</span><span class="c-sub">Your miles keep filling your cabinet and the community total, and you can welcome someone new from the Together tab whenever you're ready.</span></button></main>`;
}
function viewFinished() {
return `<main class="page onboard"><p class="mono accent">YOUR LEG IS COMPLETE</p><h1 class="display sm">Thank you for walking.</h1>
<p class="lead">Your postcards are kept in Postcards, and the miles you walked are still part of the cabinet you filled together.</p>
<p class="sub">Whenever you want to walk again, someone will be ready to walk with you.</p>
${undoCard()}
<button class="btn primary" data-act="newwalk">Start a new walk</button>
${live() ? `<button class="link small" data-act="go" data-to="settings">Settings</button>` : ""}</main>`;
}
// Finishing a leg by mistake can be undone for ten minutes. After that, support can reconnect the pair
// from the admin card, as long as neither walker has moved on.
const UNDO_MS = 10 * 60000;
function undoCard() {
const L = live() && S.srv && S.srv.last_pair;
if (!L || !L.by_me || !L.ended_at) return "";
const until = Date.parse(L.ended_at) + UNDO_MS;
if (Date.now() > until) return `<p class="sub small">Finished by mistake? Support can still reconnect you with ${esc(L.partner_name)}, as long as neither of you has started with someone new.${SUPPORT_EMAIL ? ` Write to ${esc(SUPPORT_EMAIL)}.` : ""}</p>`;
return `<div class="card"><span class="mono accent">FINISHED BY MISTAKE?</span><p>You can take it back until ${new Date(until).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, as long as ${esc(L.partner_name)} hasn't started with someone new.</p>
<button class="btn" data-act="undofinish" ${ui.undoing ? "disabled" : ""}>Undo, keep walking with ${esc(L.partner_name)}</button></div>`;
}
function adminLegsHTML() {
const legs = ui.legs;
const list = !legs ? "" : !legs.length ? `<p class="sub small">No finished legs in the last 60 days match that name.</p>`
: `<ul class="reports">${legs.map((x) => {
const why = x.account_deleted ? "One of them deleted their account." : x.reported ? "This leg ended in a report." : x.either_paired_now ? "One of them is walking with someone else now." : "";
return `<li><p><b>${esc(x.a_name)} &amp; ${esc(x.b_name)}</b>, finished ${esc(new Date(x.ended_at).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }))}${x.ended_by ? ` by ${esc(x.ended_by)}` : ""}</p>
${why ? `<p class="sub small">${why}</p>` : `<div class="tools"><button class="btn sm" data-act="reconnect" data-id="${esc(String(x.id))}">Reconnect them</button></div>`}</li>`;
}).join("")}</ul>`;
return `<span class="mono sub">RECONNECT A LEG</span><p class="sub small">For a walker who finished by mistake. Their miles are put back the way they were.</p>
<div class="inline"><input id="legname" placeholder="Trail name" autocomplete="off" value="${esc(ui.legName || "")}"><button class="btn sm" data-act="findlegs">Find</button></div>${list}`;
}
function viewFriends() {
if (live()) {
return `<main class="page"><header class="top"><span class="mono">FRIENDS</span></header>
<h1 class="display">Friends</h1><p class="sub">People you know in real life. Friends will see each other's daily miles and nothing else, and either of you can leave quietly.</p>
<div class="card"><span class="mono accent">ARRIVING IN AN UPDATE</span><p>Adding friends with a code, walking letters to each other and walking to each other's cities are on their way. For now, your Trailmate is the one walking with you.</p></div>
</main>${tabs("friends")}`;
}
const T = totals();
const limit = S.keeper ? Infinity : 3;
const onRoad = S.letters.filter((l) => !l.delivered);
return `<main class="page"><header class="top"><span class="mono">FRIENDS</span><span class="mono">${S.friends.length}${S.keeper ? "" : " OF 3"}</span></header>
<h1 class="display">Friends</h1><p class="sub">People you know in real life. Friends see each other's daily miles and nothing else, and either of you can leave quietly.</p>
<div class="card"><span class="mono accent">YOUR ACCESS CODE</span><p class="code">${S.code}</p><p class="sub">Share it with a friend so they can add you.</p>
<label class="field"><span>Your city</span><select id="mycity">${CITIES.map((c) => `<option${c.name === S.myCity ? " selected" : ""}>${c.name}</option>`).join("")}</select></label></div>
<div class="card"><span class="mono sub">ADD A FRIEND</span>
${S.friends.length >= limit ? `<p>Free walkers can connect with 3 friends. ${keeperNote("Keepers can add as many as they like.")}</p>` : `<div class="inline"><input id="fcode" maxlength="6" placeholder="Their code" autocapitalize="characters" autocomplete="off"><button class="btn primary sm" data-act="addfriend">Add</button></div><p class="sub small">In this prototype, any six characters add a demo friend.</p>`}</div>
${S.friends.map((f) => friendCard(f, T)).join("")}
${onRoad.map(letterCard).join("")}
</main>${tabs("friends")}`;
}
function friendMilesToday(f) { const m = simMilesByDay(f.since, now(), f.pace, f.name); return m[dayKey(now())] || 0; }
function friendMilesSince(f, t0) { return sum(simMilesByDay(Math.max(f.since, t0), now(), f.pace, f.name)); }
function distanceBetween(a, b) {
const A = CITIES.find((c) => c.name === a), B = CITIES.find((c) => c.name === b); if (!A || !B) return 0;
const R = 3958.8, toR = (x) => (x * Math.PI) / 180;
const dLat = toR(B.lat - A.lat), dLon = toR(B.lon - A.lon);
const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(A.lat)) * Math.cos(toR(B.lat)) * Math.sin(dLon / 2) ** 2;
return 2 * R * Math.asin(Math.sqrt(h));
}
function crossesOcean(a, b) { const A = CITIES.find((c) => c.name === a), B = CITIES.find((c) => c.name === b); return A && B && A.na !== B.na; }
function friendCard(f, T) {
const wt = S.walkTo && S.walkTo.friend === f.id ? S.walkTo : null;
let walkTo = "";
if (wt) {
const dist = Math.max(1, distanceBetween(S.myCity, f.city));
const mine = yourMilesSince(wt.since), theirs = friendMilesSince(f, wt.since);
const done = mine + theirs >= dist; const a = Math.min(100, ((mine + theirs) / dist) * 100);
walkTo = `<div class="walkto"><span class="mono sub">WALKING TO EACH OTHER · ${S.myCity.toUpperCase()} TO ${f.city.toUpperCase()}</span>
<div class="route"><span class="seg me" style="width:${a.toFixed(1)}%"></span></div>
<p class="sub">${done ? `You met in the middle.` : `${fmt(Math.max(0, dist - mine - theirs), 0)} ${unit()} apart.`}${crossesOcean(S.myCity, f.city) ? " Over water, the route follows the undersea cable that carries your messages." : ""}</p></div>`;
}
return `<div class="card friend"><div class="f-head"><span class="f-name">${esc(f.name)}</span></div>
<p class="sub">${esc(f.city)}</p>
<div class="reacts">${REACTIONS.map((r) => `<button class="pill" data-act="react" data-id="${f.id}" data-r="${esc(r)}">${esc(r)}</button>`).join("")}</div>
<div class="f-actions"><button class="btn sm" data-act="sheet" data-id="letter" data-f="${f.id}">Walk a letter</button>
${wt ? "" : `<button class="btn sm" data-act="walkto" data-id="${f.id}">Walk to each other ${keeperTag()}</button>`}
<button class="link small" data-act="unfriend" data-id="${f.id}">Remove</button></div>${walkTo}</div>`;
}
function letterCard(l) {
const f = S.friends.find((x) => x.id === l.to); if (!f) return "";
const done = yourMilesSince(l.sentAt); const frac = Math.min(1, done / l.required);
const dist = distanceBetween(S.myCity, f.city);
return `<div class="card"><span class="mono accent">A LETTER ON THE ROAD</span><p>Your letter to ${esc(f.name)} is ${fmt(dist * (1 - frac), 0)} ${unit()} from ${esc(f.city)}.</p>
<span class="bar"><span style="width:${(frac * 100).toFixed(1)}%"></span></span><p class="sub small">Your walking carries it. About ${fmt(Math.max(0, l.required - done))} more ${unit()} of your walking delivers it.</p></div>`;
}
// Settings: how this walk signs in, and adding a sign-in to a walk kept on this phone.
function accountBody() {
const how = apiSync && apiSync.signedInWith ? apiSync.signedInWith() : "phone";
if (how && how !== "phone") return `<p>You're signed in with ${PROVIDER_NAMES[how] || how}. Sign in the same way on any phone to pick up this walk.</p><button class="btn sm" data-act="signout">Sign out on this phone</button>`;
if (ui.linked === undefined || ui.linked === null) { ui.linked = []; loadLinked(); }
const have = ui.linked || [], can = (ui.providers || []).filter((p) => p !== "email" && !have.includes(p));
return `<p>Your account lives on this phone, with no email or password to remember.${have.length ? ` You can also sign in with ${have.map((p) => PROVIDER_NAMES[p] || p).join(" or ")} on any phone to pick up this walk.` : " If you delete Elsewhere from your Home Screen or clear Safari's website data, this walk can't be recovered."}</p>
${can.length ? `<p class="sub small">Add a sign-in to keep this walk if you lose or change phones.</p><div class="tools">${can.map((p) => `<button class="pill" data-act="linkprovider" data-id="${p}">Add ${PROVIDER_NAMES[p]}</button>`).join("")}</div>` : ""}`;
}
async function loadLinked() { try { const api = await API(); ui.linked = await api.linked(); softRender(); } catch (err) { ui.linked = []; } }
function viewSettings() {
const url = `${location.origin}${location.pathname}#health=`;
return `<main class="page"><button class="back" data-act="go" data-to="cabinet">${icon("back", 18)}Cabinet</button>
<h1 class="display">Settings</h1>
${S.admin ? adminCard() : `<div class="card"><span class="mono accent">KEEPER</span><p>${PRICES.monthly}, ${PRICES.yearly}, or ${PRICES.lifetime}. Full postcards, unlimited friends, walk to each other and more.</p>
<label class="switch"><input type="checkbox" id="keeper" ${S.keeper ? "checked" : ""}><span>Keeper on (a preview, nothing is charged yet)</span></label></div>`}
<div class="card"><span class="mono sub">HEIGHT AND STRIDE</span><p>${S.height ? `Your step is about ${Math.round(stepInches())} inches, so a mile takes you about ${fmtSteps(stepsFor(1))} steps.` : `Without a height, the app uses an average adult step of about ${Math.round(stepInches())} inches.`} Your Trailmate only ever sees miles.</p>
<label class="field"><span>Height</span>${heightSelect("height", S.height || "")}</label></div>
<div class="card"><span class="mono sub">UNITS</span><div class="seg2"><button class="pill${S.units === "mi" ? " solid" : ""}" data-act="units" data-id="mi">Miles</button><button class="pill${S.units === "km" ? " solid" : ""}" data-act="units" data-id="km">Kilometers</button></div></div>
<div class="card"><span class="mono sub">REAL MILES FROM APPLE HEALTH</span>
<p>Web apps can't read Apple Health on their own, so a Shortcut hands today's distance over. Build it once in the Shortcuts app:</p>
<ol class="steps"><li>Add <b>Find Health Samples</b>, with the type set to <i>Walking + Running Distance</i> and the start date set to <i>today</i>.</li>
<li>Add <b>Calculate Statistics</b> and pick <i>Sum</i>.</li>
<li>Add <b>Copy to Clipboard</b>.</li></ol>
<p>Run it, open Elsewhere and tap <b>Update from Apple Health</b> on the Cabinet. The app reads the number in ${S.units === "km" ? "kilometers" : "miles"}, the unit you've chosen above.</p>
<p class="sub small">Rather send steps? Pick <i>Step Count</i> in step 1 instead. Anything over 150 is read as steps and turned into distance with your stride. Distance is the better choice, because Health already measures it against your height and your outdoor walks.</p>
<button class="btn sm" data-act="paste">Update from Apple Health now</button>
<p class="sub small">Using it in Safari instead of from the Home Screen? Swap step 3 for <b>Open URLs</b> with this address and the Sum on the end, and the miles arrive by themselves:</p><code class="url">${esc(url)}</code>
<p class="sub small">Each run replaces today's Health total, so running it twice never double counts.</p></div>
${standalone() ? "" : `<div class="card"><span class="mono sub">PUT IT ON YOUR HOME SCREEN</span><p>In Safari, tap Share, then <b>Add to Home Screen</b>. It opens full screen like an app. The Home Screen version keeps its own walk, separate from Safari's.</p></div>`}
<div class="card"><span class="mono sub">MOTION</span><p>Tilt moves the cabinet and a hard shake sloshes it. If Reduce Motion is on in iPhone settings, everything holds still.</p>
${needsMotionPermission() ? `<button class="btn sm" data-act="motion">${motionOn ? "Tilt is on" : "Turn on tilt"}</button>` : ""}</div>
${live() ? `<div class="card"><span class="mono sub">YOUR ACCOUNT</span>${accountBody()}
<button class="btn sm danger" data-act="deleteacct">Delete my account</button><p class="sub small">Deleting erases your walk, your miles and your nods from Elsewhere's server and from this phone. Your Trailmate keeps walking, and the miles you walked together stay in their cabinet.</p></div>` : ""}
${live() && S.srv && S.srv.walker && !S.srv.pair ? `<div class="card"><span class="mono sub">YOUR TRAIL NAME</span><p>Your trail name is ${esc(S.srv.walker.name || youName())}. Between legs you can change it, and your next Trailmate will know you by the new one.</p><button class="btn sm" data-act="renamequiz">Change my name</button></div>` : ""}
${whereCard()}
${privacyCard()}
${live() || (S.admin && !isAdmin()) ? "" : `<div class="card"><span class="mono sub">PROTOTYPE TOOLS</span><p class="sub small">For trying the app without waiting for real days to pass.</p>
<div class="tools"><button class="btn sm" data-act="add" data-mi="0.5">Add 0.5 ${unit()} now</button><button class="btn sm" data-act="addsteps" data-n="1000">Add 1,000 steps</button><button class="btn sm" data-act="simday">Simulate a day</button><button class="btn sm" data-act="simweek">Jump a week</button>
${S.walk && S.walk.them ? `<button class="btn sm" data-act="stepoff">Trailmate finishes their leg</button>` : ""}<button class="btn sm danger" data-act="reset">Start over</button></div></div>`}
${S.admin ? "" : `<details class="admin-unlock"><summary class="sub small">Admin</summary><div class="inline"><input id="admincode" type="password" placeholder="Admin code" autocomplete="off" autocapitalize="off"><button class="btn sm" data-act="admin">Unlock</button></div></details>`}
<p class="sub small center">${live() ? "Elsewhere's server keeps your walk: your trail names, your daily miles, your nods, your postcards, whether you're resting, and that you agreed to the Terms as an adult. Your birth date and height never leave this phone." : "Elsewhere is a Liminal Oddities prototype. Your data stays on this phone."}</p></main>`;
}
// Where you're walking: a city typed in by hand, never read from the phone. A mile there earns that city's postcard.
function whereCard() {
const h = S.here, l = h && h.id ? LOCAL.find((x) => x.id === h.id) : null;
const toGo = l ? Math.max(0, LOCAL_MILES - localMiles(l.id)) : 0;
const status = !h ? `<p class="sub small">Nothing set. Your miles count the same everywhere.</p>`
: !l ? `<p class="sub small">Walking in ${esc(h.name)}. Elsewhere has no postcard for it yet, and your miles still count everywhere.</p>`
: S.seen[l.id] ? `<p class="sub small">Walking in ${esc(l.city)}. Its postcard is already in your Postcards.</p>`
: `<p class="sub small">Walking in ${esc(l.city)}. ${fmt(toGo * (S.units === "km" ? KM : 1), 1)} ${unit()} to go until its postcard arrives.</p>`;
return `<div class="card"><span class="mono sub">WHERE YOU'RE WALKING</span>
<p>Traveling? Type the city you're walking in, and a mile there sends you its postcard. Elsewhere never asks your phone where you are, and the city you type stays on this phone.</p>
<div class="inline"><input id="herecity" list="herecities" placeholder="Type a city" autocomplete="off" autocapitalize="words" value="${esc((h && h.name) || "")}"><datalist id="herecities">${LOCAL.map((x) => `<option value="${esc(x.city)}">`).join("")}</datalist><button class="btn sm" data-act="sethere">Set</button>${h ? `<button class="link small" data-act="clearhere">Clear</button>` : ""}</div>
${status}${l ? "" : `<p class="sub small">Postcards so far: ${LOCAL.map((x) => esc(x.city)).join(", ")}.</p>`}</div>`;
}
function privacyCard() {
return `<div class="card"><span class="mono sub">PRIVACY AND YOUR DATA</span><p>Elsewhere never asks for your location, shows no ads and sets no tracking cookies. Your Trailmate only ever sees your trail name, your miles, whether you're resting, your nods and the line you leave them.</p>
${SUPPORT_EMAIL ? `<p class="sub small">Questions, a lost walk or something wrong? Write to <a href="mailto:${esc(SUPPORT_EMAIL)}">${esc(SUPPORT_EMAIL)}</a>.</p>` : ""}
<p class="sub small">${legalLink("privacy.html", "Privacy Policy")} · ${legalLink("terms.html", "Terms")} · ${legalLink("cookies.html", "Cookies and storage")}</p>
${live() ? `<button class="btn sm" data-act="mydata" ${ui.exporting ? "disabled" : ""}>${ui.exporting ? "Gathering your data…" : "Download my data"}</button><p class="sub small">A file with everything Elsewhere keeps about you, from its server and from this phone.</p>` : ""}</div>`;
}
function adminReportsHTML() {
const r = ui.reports;
if (!r) return `<button class="btn sm" data-act="adminreports">Load reports</button>`;
if (!r.length) return `<p class="sub small">No open reports.</p><button class="link small" data-act="adminreports">Check again</button>`;
const why = { name: "Their trail name", nods: "Their nods or parting line", underage: "May be under 18", impersonation: "Pretending to be someone", other: "Something else" };
return `<ul class="reports">${r.map((x) => `<li><p><b>${esc(x.reported_name || "A walker")}</b>, ${esc(why[x.reason] || x.reason)}, ${esc(new Date(x.created_at).toLocaleDateString())}${x.reported_still_here ? (x.reports_against_them > 1 ? `, ${x.reports_against_them} reports in all` : "") : " (account deleted)"}</p>${x.note ? `<p class="sub small">${esc(x.note)}</p>` : ""}
<div class="tools"><button class="btn sm" data-act="closereport" data-id="${esc(x.id)}" data-out="actioned">Acted on it</button><button class="btn sm" data-act="closereport" data-id="${esc(x.id)}" data-out="dismissed">Dismiss</button></div></li>`).join("")}</ul>`;
}
// God mode: test walkers on the real server. They pair only with each other and never count toward everyone's totals.
function sandboxHTML() {
const list = ui.sandbox, mine = new Map(SANDBOX.profiles().map((p) => [p.id, p]));
const row = (x) => {
const status = x.partner ? `walking with ${esc(x.partner)}` : x.waiting ? "waiting for a Trailmate" : "between legs";
const here = testWalker && testWalker.id === x.id;
return `<li><p><b>${esc(x.name)}</b>${here ? " (you, now)" : ""}, ${status}, ${fmt(Number(x.miles) || 0, 1)} ${unit()}${x.resting ? ", resting" : ""}</p>
${here ? "" : mine.has(x.id) ? `<div class="tools"><button class="btn sm" data-act="sbbecome" data-id="${esc(x.id)}">Be ${esc(x.name)}</button></div>` : `<p class="sub small">Made on another phone.</p>`}</li>`;
};
return `<span class="mono sub">SANDBOX · TEST WALKERS</span>
<p class="sub small">Test walkers are real accounts on the real server. They pair, nod and finish legs exactly like anyone, but only with each other, and they never count toward everyone's totals.${testWalker ? ` You're ${esc(testWalker.name)} right now.` : ""}</p>
${!list ? `<button class="btn sm" data-act="sbload">Show test walkers</button>` : !list.length ? `<p class="sub small">No test walkers yet.</p>` : `<ul class="reports">${list.map(row).join("")}</ul>`}
<div class="tools"><button class="btn sm" data-act="sbmake" ${ui.sbBusy ? "disabled" : ""}>Make a test walker</button>${testWalker ? `<button class="btn sm" data-act="sbhome">Back to my own walk</button>` : ""}</div>
<span class="mono sub">TIME, FOR TEST WALKERS ONLY</span>
<div class="tools"><button class="btn sm" data-act="sbdays" data-n="1" ${ui.sbBusy ? "disabled" : ""}>A day passes</button><button class="btn sm" data-act="sbdays" data-n="7" ${ui.sbBusy ? "disabled" : ""}>A week passes</button></div>
<p class="sub small">Every test walker's days move back together, so today's steps become yesterday's and a new day starts. Real walkers are never touched.</p>
${testWalker ? "" : `<button class="btn sm danger" data-act="sbclear" ${ui.sbBusy ? "disabled" : ""}>Delete every test walker</button>`}`;
}
async function loadSandbox() {
try { const api = await API(); ui.sandbox = await api.sandboxWalkers() || []; SANDBOX.keepOnly(ui.sandbox.map((x) => x.id)); } catch (err) { toast("Couldn't load test walkers."); }
softRender();
}
function adminCard() {
return `<div class="card admin"><span class="mono accent">ADMIN</span>
<p>Choose whose eyes you're looking through. Admin sees everything, Keeper sees a paying walker's app, and Free shows every place the app asks someone to become a Keeper.</p>
<div class="seg3b">${VIEWS.map((v) => `<button class="pill${S.view === v ? " solid" : ""}" data-act="view" data-id="${v}">${v === "admin" ? "Admin" : v === "keeper" ? "Keeper" : "Free"}</button>`).join("")}</div>
${isAdmin() ? `${live() ? "" : `<span class="mono sub">MOVE THE PAIR TO</span><div class="chips">${[100, 500, 1500, 3000].map((m) => `<button class="pill" data-act="jump" data-mi="${m}">${fmtSteps(m)} mi</button>`).join("")}</div>`}
<span class="mono sub">PREVIEW A COLLECTIVE CELEBRATION</span><div class="chips">${COLL_MILESTONES.map((m) => `<button class="pill" data-act="celebrate" data-id="${m.id}">${esc(m.name)}</button>`).join("")}</div>
${WALK_NOW ? `<span class="mono sub">WALK NOW PAIRS YOU WITH</span><div class="chips">${[["", "Whoever's out"], ["elsewhere", "Your Trailmate"], ["stranger", "A stranger"], ["recorded", "A recorded walk"]].map(([k, label]) => `<button class="pill${(S.walkPreview || "") === k ? " solid" : ""}" data-act="walkprev" data-id="${k}">${label}</button>`).join("")}</div>
<label class="switch"><input type="checkbox" id="simsteps" ${S.simSteps ? "checked" : ""}><span>Simulate my steps on walks, even on a phone</span></label>` : ""}
<p class="sub small">In Admin view Postcards lists every one and the dark vessels show their names.</p>` : ""}
${isAdmin() && live() && !testWalker ? `<a class="btn sm" href="dashboard.html" style="color:var(--text);text-decoration:none;align-self:flex-start">Open the dashboard</a>` : ""}
${isAdmin() && live() && !testWalker ? `<span class="mono sub">REPORTS FROM WALKERS</span>${adminReportsHTML()}${adminLegsHTML()}` : ""}
${live() ? sandboxHTML() : ""}
${testWalker ? "" : S.door ? `<button class="link small" data-act="closedoor">Close the admin account on this device</button>` : `<button class="link small" data-act="lockadmin">Turn off admin on this phone</button>`}</div>`;
}
function sheet() {
if (!ui.sheet) return "";
if (ui.sheet.id === "styles") {
const dn = S.style === "daynight" || !S.keeper;
const glyph = (d) => `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
return `<div class="scrim" data-act="close"></div><div class="dropdown" role="dialog" aria-label="Display styles"><h2 class="display xs">Display your cabinet as</h2>
<button class="srow${dn ? " on" : ""}" data-act="style" data-id="daynight">${glyph(DAYNIGHT_GLYPH)}<span class="s-body"><span class="s-name">Day and night</span><span class="sub small">Engraved plates by day, constellations by night.</span></span><span class="mono sub">${dn ? "SHOWING" : ""}</span></button>
<div class="seg3" role="group" aria-label="When it turns to night">${[["auto", "Follow my iPhone"], ["day", "Always day"], ["night", "Always night"]].map(([id, label]) => `<button class="pill${S.dayNight === id ? " solid" : ""}" data-act="daynight" data-id="${id}">${label}</button>`).join("")}</div>
<p class="mono sub sect">KEEPER STYLES</p>
${STYLES.map((s) => { const on = S.keeper && S.style === s.id; return `<button class="srow${on ? " on" : ""}" data-act="style" data-id="${s.id}">${glyph(s.glyph)}<span class="s-body"><span class="s-name">${s.name}${keeperTag()}</span><span class="sub small">${s.note}</span></span><span class="mono sub">${on ? "SHOWING" : ""}</span></button>`; }).join("")}
<p class="sub small more">Dozens more Keeper styles arrive through the year.</p></div>`;
}
if (ui.sheet.id === "celebrate") {
const m = COLL_MILESTONES.find((x) => x.id === ui.sheet.m) || COLL_MILESTONES[0];
const bits = Array.from({ length: 40 }, (_, j) => `<i style="--a:${Math.round(rnd("ca" + j) * 360)}deg;--d:${Math.round(90 + rnd("cd" + j) * 150)}px;--s:${(3 + rnd("cs" + j) * 6).toFixed(1)}px;animation-delay:${(rnd("cl" + j) * 2.6).toFixed(2)}s"></i>`).join("");
return `<div class="celebrate" role="dialog" aria-label="${esc(m.name)}" style="--tc:${m.color}"><div class="burst" aria-hidden="true">${bits}</div>
<div class="cel-body"><div class="cel-glyph">${glyphSVG(m.glyph, 96)}</div><p class="mono">EVERYONE, TOGETHER</p><h2 class="display">${esc(m.name)}</h2>
<p class="lead">${esc(m.line)}</p><p class="sub">Your miles are part of it, and so are your Trailmate's.</p><button class="btn primary" data-act="close">Keep walking</button></div></div>`;
}
if (ui.sheet.id === "finish") {
const tn = themName() || "your Trailmate";
const pick = ui.sheet.line == null ? -1 : ui.sheet.line;
return `<div class="scrim" data-act="close"></div><div class="sheet" role="dialog" aria-label="Finish your leg"><span class="mono accent">FINISH YOUR LEG</span>
<h2 class="display sm">Thank you for walking.</h2>
<p>You and ${esc(tn)} have walked ${fmt(totals().pair)} ${unit()} together, and every one of those miles stays in the cabinet. ${esc(tn)} keeps walking, and someone new carries the next leg with them. Your postcards stay with you.</p>
<span class="mono sub">LEAVE ${esc(tn).toUpperCase()} A LINE, IF YOU LIKE</span>
<div class="chips">${PARTING_LINES.map((l, k) => `<button class="pill${pick === k ? " solid" : ""}" data-act="pickline" data-id="${k}">${esc(l)}</button>`).join("")}</div>
<p class="sub small">Only need a break? Resting keeps your place for as long as you like. If you finish by mistake, you can undo it for ten minutes.</p>
<button class="btn primary" data-act="finishleg">Finish my leg</button><button class="btn" data-act="restinstead">Rest instead</button></div>`;
}
if (ui.sheet.id === "report") {
const P = S.srv && (S.srv.pair || S.srv.last_pair);
const tn = (S.srv && S.srv.pair && S.srv.pair.partner_name) || (S.srv && S.srv.last_pair && S.srv.last_pair.partner_name) || themName() || "your Trailmate";
return `<div class="scrim" data-act="close"></div><div class="sheet" role="dialog" aria-label="Block this Trailmate"><span class="mono accent">BLOCK</span>
<h2 class="display sm">Block ${esc(tn)}?</h2>
${P ? `<p>Blocking ends your leg with ${esc(tn)} right away, and Elsewhere never pairs the two of you again. ${esc(tn)} isn't told.</p>
<label class="field"><span>Anything Elsewhere should know (optional)</span><textarea id="reportnote" rows="3" maxlength="500">${esc(ui.sheet.note || "")}</textarea></label>
<button class="btn primary" data-act="sendreport" ${ui.sheet.sending ? "disabled" : ""}>${ui.sheet.sending ? "Blocking…" : "Block and end this leg"}</button>` : `<p>You don't have a Trailmate to block right now.</p>`}
<button class="btn" data-act="close">Cancel</button></div>`;
}
if (ui.sheet.id === "keeper") {
return `<div class="scrim" data-act="close"></div><div class="sheet" role="dialog" aria-label="Keeper"><span class="mono accent">KEEPER</span><h2 class="display sm">Everything, for the whole year.</h2>
<p>Every Keeper style for your cabinet, full postcards, a permanent postcard collection, seasonal journeys, unlimited friends, walk to each other, walk home, pioneer walks and night sounds.</p>
<p class="sub">${PRICES.monthly} · ${PRICES.yearly} · ${PRICES.lifetime}</p><button class="btn primary" data-act="keeperon">Turn on Keeper (preview)</button><button class="btn" data-act="close">Not now</button></div>`;
}
if (ui.sheet.id === "letter") {
const f = S.friends.find((x) => x.id === ui.sheet.f);
const blocked = !S.keeper && S.letters.some((l) => !l.delivered);
return `<div class="scrim" data-act="close"></div><div class="sheet" role="dialog" aria-label="Write a letter"><span class="mono accent">WALK A LETTER</span><h2 class="display sm">To ${esc(f ? f.name : "")}</h2>
${blocked ? `<p>You already have a letter on the road. Free walkers send one at a time; Keepers can send several at once.</p>${keeperNote("See what Keepers get.")}` : `<p class="sub">Your own walking carries it from ${esc(S.myCity)} to ${esc(f ? f.city : "")}. It arrives after about a week of your usual walking.</p>
<textarea id="lettertext" rows="6" placeholder="Write anything.">${esc(ui.draft)}</textarea><button class="btn primary" data-act="sendletter" data-f="${f ? f.id : ""}">Send it walking</button>`}
<button class="btn" data-act="close">Close</button></div>`;
}
return "";
}
/* ------------------------------------------------------------------ */
/* Render loop                                                          */
/* ------------------------------------------------------------------ */
const app = document.getElementById("app");
function render() {
document.body.dataset.style = look();
document.body.toggleAttribute("data-moon", !!(S.seenColl && S.seenColl.moon));
let html = "";
if (LIVE && S.onboarded && !S.live) {
html = viewUpgrade();
} else if (!S.onboarded || !S.walk) {
html = route.name === "age" ? viewAge() : route.name === "start" ? viewStart() : route.name === "signin" ? viewSignin() : route.name === "name" ? viewName() : route.name === "admindoor" ? viewAdminDoor() : viewWelcome();
} else if (live() && !(S.srv && S.srv.walker)) {
html = viewConnecting();
} else if (live() && S.walk.status === "finished" && route.name !== "settings") {
html = viewFinished();
} else {
const T = totals(); lastYour = T.yourTotal; detect(T);
switch (route.name) {
case "vessel": html = viewVessel(route.id); break;
case "postcard": html = viewPostcard(route.id); break;
case "journal": html = viewJournal(); break;
case "together": html = viewTogether(); break;
case "friends": html = viewFriends(); break;
case "settings": html = viewSettings(); break;
case "name": html = viewName(); break;
case "handoff": html = S.walk.status === "handoff" ? viewHandoff() : viewCabinet(); break;
case "finished": html = viewFinished(); break;
case "walk": html = WALK_NOW ? viewWalk() : viewCabinet(); break;
case "walkdone": html = WALK_NOW ? viewWalkDone() : viewCabinet(); break;
default: html = viewCabinet();
}
html += revealCard();
}
const pill = testWalker && !["walk", "walkdone"].includes(route.name) ? `<button class="viewpill" data-act="go" data-to="settings" aria-label="Test walker tools">TEST WALKER <b>${esc(testWalker.name.toUpperCase())}</b></button>`
: S.admin && S.onboarded && !["walk", "walkdone"].includes(route.name) ? `<button class="viewpill" data-act="cycleview" aria-label="Switch view">VIEWING AS <b>${S.view.toUpperCase()}</b></button>` : "";
const out = html + pill + sheet();
if (out === lastHTML) return;
lastHTML = out;
const y = window.scrollY;
app.innerHTML = out;
updateLive();
updateWalkDOM();
if (route.keepScroll) window.scrollTo(0, y);
}
let lastHTML = "";
function go(name, extra = {}) { route = { name, ...extra, from: route }; ui.sheet = null; render(); window.scrollTo(0, 0); }
/* ------------------------------------------------------------------ */
/* Toasts                                                               */
/* ------------------------------------------------------------------ */
const toastEl = document.getElementById("toast");
let toastTimer = 0;
function toast(msg, id) {
toastEl.innerHTML = `<button class="toast-btn" ${id ? `data-act="postcard" data-id="${id}"` : 'data-act="dismiss"'}>${esc(msg)}</button>`;
toastEl.classList.add("show");
clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("show"), 4200);
}
toastEl.addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (!b) return; toastEl.classList.remove("show"); if (b.dataset.act === "postcard") go("postcard", { id: b.dataset.id }); });
/* ------------------------------------------------------------------ */
/* Actions                                                              */
/* ------------------------------------------------------------------ */
function logMiles(mi, at = now()) { S.log.push({ mi, at, day: dayKey(at) }); countHere(mi); }
// Miles walked while a city is typed in under "Where you're walking" count toward that city's postcard.
// Only the running total per city is kept, on this phone; the city itself never leaves it.
function countHere(mi) { if (!(mi > 0) || !S.here || !S.here.id) return; S.hereMiles = S.hereMiles || {}; S.hereMiles[S.here.id] = (S.hereMiles[S.here.id] || 0) + mi; }
function localMiles(id) { return (S.hereMiles && S.hereMiles[id]) || 0; }
function simulateDay() {
const t = now(); const today = dayKey(t);
if (!S.resting && !(S.health[today] > 0)) logMiles(1.5 + Math.random() * 3, startOfDay(t) + 18 * 3600000);
S.simOffset = (S.simOffset || 0) + DAY;
}
app.addEventListener("input", (e) => {
if (e.target.id === "birth") {
ui.onboard.birth = e.target.value;
const age = e.target.value ? ageOf(e.target.value) : null;
app.querySelectorAll("[data-age-gate]").forEach((btn) => { btn.disabled = !(age !== null && age >= 18); });
const warn = document.getElementById("agewarn"); if (warn) warn.hidden = !(age !== null && age < 18);
}
if (e.target.id === "lettertext") ui.draft = e.target.value;
if (e.target.id === "emailaddr") ui.email = { ...(ui.email || {}), address: e.target.value.trim() };
if (e.target.id === "emailcode") ui.email = { ...(ui.email || {}), code: e.target.value.replace(/\s/g, "") };
if (e.target.id === "legname") ui.legName = e.target.value;
if (e.target.id === "reportnote" && ui.sheet) ui.sheet.note = e.target.value;
});
app.addEventListener("change", (e) => {
if (e.target.id === "keeper") { S.keeper = e.target.checked; save(); render(); }
if (e.target.id === "simsteps") { S.simSteps = e.target.checked; save(); }
if (e.target.id === "leftbehind") { const w = S.walks[S.walks.length - 1]; if (w) { w.left = e.target.checked; save(); if (w.walkId && live()) API().then((api) => api.walkNowShare(w.walkId, w.left)).catch(() => toast("Elsewhere couldn't change that just now. Try again in a moment.")); if (w.left) toast("Your walk will keep someone company."); } }
if (e.target.id === "mycity") { S.myCity = e.target.value; save(); render(); }
if (e.target.id === "height") { if (!S.onboarded) ui.onboard.height = e.target.value; else { S.height = e.target.value ? Number(e.target.value) : null; save(); render(); } }
});
app.addEventListener("click", async (e) => {
const b = e.target.closest("[data-act]"); if (!b || b.getAttribute("aria-disabled") === "true" || b.disabled) return;
const a = b.dataset.act, id = b.dataset.id;
switch (a) {
case "go": if (id === undefined) go(b.dataset.to); break;
case "back": route = route.from && route.from.name !== route.name ? route.from : { name: "cabinet" }; ui.sheet = null; render(); break;
case "ob-age": go("name"); break;
case "renamequiz": ui.quiz = null; go("name"); break;
case "namepick": ui.quiz.pick = Number(id); render(); break;
case "namekeep": { const z = ui.quiz; if (z && z.pick != null) await keepTrailName(z.options[z.pick]); break; }
case "ob-start": if (LIVE) { await askMotion(); joinLive(); } else go("start"); break;
case "joinlive": await askMotion(); joinLive(); break;
case "signin": {
const agreed = route.name === "age";
if (agreed) { keepPending(); ui.pendingAgreed = true; }
if (id === "email") { go("signin"); break; }
try { const api = await API(); await api.signInWith(id); } catch (err) { toast(`Elsewhere couldn't reach ${PROVIDER_NAMES[id] || "that sign-in"} just now. Try again.`); }
break;
}
case "emailsend": {
const addr = (ui.email && ui.email.address) || "";
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(addr)) { toast("That email doesn't look right."); break; }
try { const api = await API(); await api.emailCode(addr); ui.email = { address: addr, sent: true }; softRender(); }
catch (err) { toast("Elsewhere couldn't send a code just now. Wait a minute and try again."); }
break;
}
case "emailagain": ui.email = { address: (ui.email && ui.email.address) || "" }; softRender(); break;
case "emailverify": {
const e2 = ui.email || {};
try { const api = await API(); await api.verifyEmailCode(e2.address, e2.code); ui.email = null; afterSignIn(); }
catch (err) { toast("That code didn't work. Check it, or ask for a new one."); }
break;
}
case "linkprovider": try { const api = await API(); await api.linkProvider(id); } catch (err) { toast("Adding a sign-in isn't open yet. Your walk stays on this phone."); } break;
case "signout": {
let sure = false;
try { sure = window.confirm("Sign out of Elsewhere on this phone? Your walk stays on Elsewhere, and signing in again picks it up."); } catch (err) { sure = false; }
if (!sure) break;
const api = await API(); await api.signOut();
const keep = { units: S.units, style: S.style, dayNight: S.dayNight };
S = { ...freshState(), ...keep }; save(); ui.onboard = { birth: "", height: "", pick: null }; go("welcome");
break;
}
case "retry": S.offline = false; softRender(); refresh(); break;
case "deleteacct": {
let sure = false;
try { sure = window.confirm("Delete your account? Your walk, your miles and your nods are erased from Elsewhere's server and from this phone. This can't be undone."); } catch (err) { sure = false; }
if (!sure) break;
try {
const api = await API(); await api.deleteAccount();
if (testWalker) { SANDBOX.goHome(true); break; }
S = freshState(); save(); ui = { sheet: null, draft: "", onboard: { birth: "", height: "", pick: null }, joining: false, pendingAdmin: null };
go("welcome"); toast("Your account is deleted.");
} catch (err) { toast("Elsewhere couldn't delete your account just now. Try again when you have a signal."); }
break;
}
case "ob-pick": ui.onboard.pick = id; route.keepScroll = true; render(); route.keepScroll = false; break;
case "ob-go": {
await askMotion();
S.birth = ui.onboard.birth; S.height = ui.onboard.height ? Number(ui.onboard.height) : null; S.onboarded = true;
if (ui.onboard.pick === "fresh") startFresh(); else startRelay(RELAY_OFFERS.find((o) => o.id === ui.onboard.pick));
save(); go("cabinet"); setTimeout(tick, 6200); break;
}
case "vessel": go("vessel", { id }); break;
case "postcard": go("postcard", { id }); break;
case "sheet": ui.sheet = { id, f: b.dataset.f }; if (id === "letter") ui.draft = ""; route.keepScroll = true; render(); route.keepScroll = false; break;
case "close": ui.sheet = null; route.keepScroll = true; render(); route.keepScroll = false; break;
case "style":
if (id !== "daynight" && !S.keeper) { ui.sheet = { id: "keeper" }; route.keepScroll = true; render(); route.keepScroll = false; break; }
S.style = id; ui.sheet = null; save(); route.keepScroll = true; render(); route.keepScroll = false; break;
case "daynight": S.dayNight = id; if (!S.keeper || S.style !== "daynight") S.style = "daynight"; save(); route.keepScroll = true; render(); route.keepScroll = false; break;
case "shake": await askMotion(); shake(); break;
case "motion": await askMotion(); route.keepScroll = true; render(); route.keepScroll = false; break;
case "rest":
S.resting = !S.resting; save(); render();
if (live()) { const on = S.resting; API().then((api) => api.setResting(on)).then(refresh).catch(() => toast("Elsewhere couldn't reach the trail. Try again in a moment.")); }
break;
case "welcome":
if (live()) { afterLeg("welcome"); S.walk.status = "waiting"; save(); go("cabinet"); API().then((api) => api.requestPair()).then(refresh).catch(() => refresh()); break; }
welcomeWalker(); save(); go("cabinet"); break;
case "hold":
if (live()) { afterLeg("hold", { until: now() + 7 * DAY }); S.walk.status = "holding"; S.walk.holdUntil = S.walk.after.until; save(); go("cabinet"); break; }
S.walk.status = "holding"; S.walk.holdUntil = now() + 7 * DAY; save(); go("cabinet"); break;
case "alone": if (live()) afterLeg("alone"); S.walk.status = "alone"; save(); go("together"); break;
case "revealseen": S.revealSeen = revealKey(); save(); softRender(); break;
case "keeperon": S.keeper = true; ui.sheet = null; save(); toast("Keeper is on as a preview."); route.keepScroll = true; render(); route.keepScroll = false; break;
case "units": S.units = id; save(); render(); break;
case "sethere": {
const typed = ((document.getElementById("herecity") || {}).value || "").trim().slice(0, 60);
if (!typed) { toast("Type the city you're walking in first."); break; }
const l = findLocal(typed);
S.here = { name: l ? l.city : typed, id: l ? l.id : null, since: now() }; save();
toast(l ? (S.seen[l.id] ? `Walking in ${l.city}. You already have its postcard.` : `Walking in ${l.city}. Walk a mile there for its postcard.`) : `Walking in ${typed}. No postcard for it yet.`);
softRender(); break;
}
case "clearhere": S.here = null; save(); toast("Cleared. Your miles count the same everywhere."); softRender(); break;
case "solo": {
const on = b.dataset.on === "1"; S.walk.waitForPair = !on;
const W = S.srv && S.srv.walker; if (W && typeof W.count_solo === "boolean") { W.count_solo = on; API().then((api) => api.setCountSolo(on)).catch(() => {}); }
save(); toast(on ? "Your miles count from today." : "Your miles start counting once you're paired."); softRender(); break;
}
case "add": logMiles(parseFloat(b.dataset.mi) / (S.units === "km" ? KM : 1)); save(); toast(`Added ${b.dataset.mi} ${unit()}.`); render(); break;
case "addsteps": { const n = Number(b.dataset.n); logMiles(milesFor(n)); save(); toast(`Added ${fmtSteps(n)} steps, ${fmt(milesFor(n), 2)} ${unit()} at your stride.`); render(); break; }
case "simday": simulateDay(); tick(); save(); toast("A day passed."); render(); break;
case "simweek": for (let k = 0; k < 7; k++) { simulateDay(); tick(true); } save(); toast("A week passed."); render(); break;
case "stepoff": stepOff(); save(); go("handoff"); break;
case "pickline": ui.sheet.line = ui.sheet.line === Number(id) ? null : Number(id); route.keepScroll = true; render(); route.keepScroll = false; break;
case "restinstead":
S.resting = true; ui.sheet = null; save(); toast("You're resting. Your place is kept."); softRender();
if (live()) API().then((api) => api.setResting(true)).then(refresh).catch(() => {});
break;
case "finishleg": {
const line = ui.sheet.line == null ? null : ui.sheet.line;
if (live()) {
try { const api = await API(); await api.finishLeg(line); } catch (err) { toast("Elsewhere couldn't reach the trail. Try again in a moment."); break; }
ui.sheet = null; S.walk.status = "finished"; S.walk.them = null; save(); go("finished"); refresh(); break;
}
S.walk.finishedLine = line == null ? null : PARTING_LINES[line]; S.walk.status = "finished"; S.walk.them = null; ui.sheet = null; save(); go("finished"); break;
}
case "newwalk":
if (live()) {
try { const api = await API(); await api.startNewWalk(); } catch (err) { toast("Elsewhere couldn't reach the trail. Try again in a moment."); break; }
S.walk.status = "waiting"; S.walk.after = null; S.walk.intro = null; save(); go("cabinet"); refresh(); break;
}
S.log = []; S.health = {}; S.resting = false; startFresh(); save(); go("cabinet"); setTimeout(tick, 6200); break;
case "view": setView(id); route.keepScroll = true; render(); route.keepScroll = false; break;
case "cycleview": { const v = VIEWS[(VIEWS.indexOf(S.view) + 1) % VIEWS.length]; setView(v); toast(v === "admin" ? "Viewing as admin: everything is open." : v === "keeper" ? "Viewing as a Keeper." : "Viewing as a free walker. Keeper prompts are showing."); route.keepScroll = true; render(); route.keepScroll = false; break; }
case "admin": { const el = document.getElementById("admincode"); await tryAdmin(el ? el.value : ""); break; }
case "sendreport": {
if (!ui.sheet || ui.sheet.sending) break;
const tn0 = (S.srv && ((S.srv.pair && S.srv.pair.partner_name) || (S.srv.last_pair && S.srv.last_pair.partner_name))) || themName() || "them";
ui.sheet.sending = true; route.keepScroll = true; render(); route.keepScroll = false;
try { const api = await API(); await api.reportTrailmate("other", (ui.sheet.note || "").trim().slice(0, 500)); }
catch (err) { if (ui.sheet) ui.sheet.sending = false; { const m = String((err && err.message) || ""); toast(m.includes("too many") ? "You've blocked a lot of Trailmates today. Try again tomorrow." : m.includes("no trailmate") ? "That leg ended more than a week ago, so Elsewhere can't block it from here. Write to support instead." : "Elsewhere couldn't send that. Try again in a moment."); } route.keepScroll = true; render(); route.keepScroll = false; break; }
const wasActive = S.walk && S.walk.status === "active";
ui.sheet = null;
if (wasActive) { S.walk.status = "finished"; S.walk.them = null; save(); go("finished"); } else render();
toast(`Blocked. You won't be paired with ${tn0} again.`); refresh(); break;
}
case "mydata": {
if (ui.exporting) break;
ui.exporting = true; route.keepScroll = true; render(); route.keepScroll = false;
try {
const api = await API(); const server = await api.myData();
const phone = { birth_date: S.birth || null, height_inches: S.height || null, units: S.units, city: S.myCity || null, walking_in: S.here ? S.here.name : null, local_postcard_miles: S.hereMiles || {}, friends: S.friends || [], letters: S.letters || [], postcards: S.seen || {} };
const out = { exported_at: new Date().toISOString(), from_elsewhere_server: server, only_on_this_phone: phone };
const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
const name = `elsewhere-my-data-${dayKey(Date.now())}.json`;
const file = typeof File === "function" ? new File([blob], name, { type: "application/json" }) : null;
if (file && navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: "My Elsewhere data" }); } catch (err) { /* closed the share sheet */ } }
else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }
} catch (err) { toast("Elsewhere couldn't gather your data. Try again in a moment."); }
ui.exporting = false; route.keepScroll = true; render(); route.keepScroll = false; break;
}
case "adminreports": try { const api = await API(); ui.reports = await api.adminReports(false) || []; } catch (err) { toast("Couldn't load reports."); } route.keepScroll = true; render(); route.keepScroll = false; break;
case "closereport": try { const api = await API(); await api.closeReport(id, b.dataset.out); ui.reports = (ui.reports || []).filter((x) => x.id !== id); toast("Report closed."); } catch (err) { toast("Couldn't close that report."); } route.keepScroll = true; render(); route.keepScroll = false; break;
case "undofinish": {
ui.undoing = true; softRender();
try { const api = await API(); await api.undoFinishLeg(); S.walk.after = null; save(); await refresh(); go("cabinet"); toast("Undone. You're still walking together."); }
catch (err) {
const m = (err && err.message) || "";
toast(/too late/.test(m) ? "It's been more than ten minutes, so support has to reconnect you."
: /someone else/.test(m) ? "Your Trailmate has already started with someone new, so this leg can't reopen."
: /new walk/.test(m) ? "One of you has started a new walk since, so this leg can't reopen."
: "Elsewhere couldn't undo that just now. Try again in a moment.");
}
ui.undoing = false; softRender(); break;
}
case "findlegs": try { const api = await API(); ui.legs = await api.adminFindLegs((ui.legName || "").trim()) || []; } catch (err) { toast("Couldn't search legs."); } softRender(); break;
case "reconnect": {
const leg = (ui.legs || []).find((x) => String(x.id) === id); if (!leg) break;
let note = null;
try { note = window.prompt(`Reconnect ${leg.a_name} and ${leg.b_name}? Add a note for the support log (what the walker asked for).`, ""); } catch (err) { note = null; }
if (note === null) break;
try { const api = await API(); await api.adminReconnect(leg.id, note); ui.legs = ui.legs.filter((x) => x !== leg); toast(`${leg.a_name} and ${leg.b_name} are walking together again.`); }
catch (err) { toast(`Couldn't reconnect: ${(err && err.message) || "try again"}.`); }
softRender(); break;
}
case "sbload": loadSandbox(); break;
case "sbbecome": SANDBOX.become(id); break;
case "sbhome": SANDBOX.goHome(); break;
case "sbmake": {
if (ui.sbBusy) break;
ui.sbBusy = true; softRender();
try {
const api = await API(); const p = await api.sandboxWalker();
SANDBOX.add(p); toast(`${p.name} is ready. Tap Be ${p.name} to walk as them.`);
} catch (err) { toast(err && err.message === "full" ? "That's the most test walkers at once. Delete them to start fresh." : "Couldn't make a test walker."); }
ui.sbBusy = false; await loadSandbox(); break;
}
case "sbdays": {
if (ui.sbBusy) break;
const n = Number(b.dataset.n) || 1;
ui.sbBusy = true; softRender();
try {
const api = await API(); await api.sandboxPassDays(n);
if (testWalker) { SANDBOX.shiftWalk(S, n); save(); }
SANDBOX.shiftStored(n);
toast(n === 1 ? "A day passed for every test walker." : `${n} days passed for every test walker.`);
} catch (err) { toast("Couldn't move time just now."); }
ui.sbBusy = false; if (testWalker) await refresh(); await loadSandbox(); break;
}
case "sbclear": {
let sure = false;
try { sure = window.confirm("Delete every test walker? Their walks end and their accounts are erased. Real walkers aren't touched."); } catch (err) { sure = false; }
if (!sure || ui.sbBusy) break;
ui.sbBusy = true; softRender();
try { const api = await API(); const n = await api.sandboxClear(); SANDBOX.forgetAll(); toast(`Deleted ${n} test walker${n === 1 ? "" : "s"}.`); } catch (err) { toast("Couldn't delete the test walkers."); }
ui.sbBusy = false; await loadSandbox(); break;
}
case "admindoor": { const el = document.getElementById("admincode"); await openAdminDoor(el ? el.value : ""); break; }
case "closedoor": if (!testWalker) SANDBOX.closeDoor(); break;
case "lockadmin": S.admin = false; setView("free"); toast("Admin is off on this phone."); render(); break;
case "jump": { const T = totals(), need = Number(b.dataset.mi) - T.pair; if (need > 0) logMiles(need); save(); toast(need > 0 ? `Added ${fmt(need)} ${unit()} to your walking.` : "The pair is already past that."); render(); break; }
case "celebrate": ui.sheet = { id: "celebrate", m: id }; render(); break;
case "walknow": await askMotion(); startLiveWalk(); break;
case "endwalk": endLiveWalk(); break;
case "walkprev": S.walkPreview = id || null; save(); route.keepScroll = true; render(); route.keepScroll = false; break;
case "nod": {
const L = S.liveWalk; if (!L || !L.name || !nodsLeft()) break;
logNod("you", L.name, { walk: L.startedAt, pair: L.kind === "elsewhere" });
if (L.srv) { S.sentToday = (S.sentToday || 0) + 1; save(); route.keepScroll = true; render(); route.keepScroll = false; const nb2 = app.querySelector(".nod-btn"); if (nb2) nb2.classList.add("pop"); toast(`You nodded at ${L.name}.`); srvNod(L); break; }
if (L.kind !== "recorded" && Math.random() < 0.65) L.nodBackAt = Date.now() + (6 + Math.random() * 14) * 1000;
save(); route.keepScroll = true; render(); route.keepScroll = false;
const nb = app.querySelector(".nod-btn"); if (nb) nb.classList.add("pop");
toast(`You nodded at ${L.name}.`); break;
}
case "nodpair": {
const tn = themName(); if (!tn || !nodsLeft()) break;
if (live()) {
S.nodLog.push({ from: "you", name: tn, at: Date.now(), pair: true }); S.sentToday += 1; save();
toast(`You nodded at ${tn}.`); softRender();
try { const api = await API(); await api.sendNod(); }
catch (err) { toast(/five nods/.test(String(err && err.message)) ? "That's all your nods for today." : "Your nod didn't go through. Try again in a moment."); }
refresh(); break;
}
logNod("you", tn, { pair: true });
if (Math.random() < 0.5) S.pairNodBack = Date.now() + (20 + Math.random() * 70) * 1000;
save(); toast(`You nodded at ${tn}.`); route.keepScroll = true; render(); route.keepScroll = false; break;
}
case "paste": {
let txt = "";
try { txt = await navigator.clipboard.readText(); } catch (err) { /* refused */ }
const r = readHealthValue(txt);
if (!r) { toast("Run your Health Shortcut first, then tap this again."); break; }
applyHealth(r.mi); toast(healthMsg(r)); render(); break;
}
case "reset": if (confirmReset()) { S = freshState(); save(); ui = { sheet: null, draft: "", onboard: { birth: "", height: "", pick: null } }; go("welcome"); } break;
case "addfriend": {
const v = (document.getElementById("fcode").value || "").trim().toUpperCase();
if (v.length !== 6) { toast("Codes are six characters."); break; }
const name = FRIEND_NAMES[S.friends.length % FRIEND_NAMES.length];
const city = CITIES[Math.floor(hash(v) * CITIES.length)].name;
S.friends.push({ id: "f" + Date.now(), name, city, pace: 1.5 + hash(v + "p") * 2.5, since: now() });
save(); toast(`${name} is now a friend.`); render(); break;
}
case "unfriend": S.friends = S.friends.filter((f) => f.id !== id); S.letters = S.letters.filter((l) => l.to !== id); if (S.walkTo && S.walkTo.friend === id) S.walkTo = null; save(); render(); break;
case "react": toast(`Sent “${b.dataset.r}” to ${S.friends.find((f) => f.id === id).name}.`); break;
case "walkto": if (!S.keeper) { ui.sheet = { id: "keeper" }; route.keepScroll = true; render(); route.keepScroll = false; break; } S.walkTo = { friend: id, since: now() }; save(); render(); break;
case "sendletter": {
const text = (document.getElementById("lettertext").value || "").trim(); if (!text) { toast("Write something first."); break; }
const pace = yourPace();
S.letters.push({ id: "l" + Date.now(), to: b.dataset.f, text, sentAt: now(), required: Math.min(21 * pace, Math.max(2 * pace, 7 * pace)) });
ui.sheet = null; ui.draft = ""; save(); toast("Your letter is on the road."); render(); break;
}
}
});
function confirmReset() { try { return window.confirm("Start over? This erases your walk on this phone."); } catch (err) { return true; } }
/* ------------------------------------------------------------------ */
/* Motion: tilt and shake                                              */
/* ------------------------------------------------------------------ */
let motionOn = false, motionSeen = false;
let smMag = 9.8, prevMag = 9.8, rising = false, lastStepT = 0;
function stepDetect(m) {
smMag = smMag * 0.75 + m * 0.25;
const t = Date.now();
if (smMag < prevMag && rising) { if (prevMag > 10.9 && t - lastStepT > 300) { S.liveWalk.mySteps += 1; lastStepT = t; } rising = false; }
else if (smMag > prevMag) rising = true;
prevMag = smMag;
}
const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
const standalone = () => window.navigator.standalone === true || window.matchMedia("(display-mode: standalone)").matches;
const needsMotionPermission = () => typeof DeviceOrientationEvent !== "undefined" && typeof DeviceOrientationEvent.requestPermission === "function";
async function askMotion() {
if (motionOn) return;
try {
if (needsMotionPermission()) {
const r1 = await DeviceOrientationEvent.requestPermission();
if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") await DeviceMotionEvent.requestPermission();
if (r1 !== "granted") return;
}
listenMotion();
} catch (err) { /* permission refused */ }
}
let pending = null, raf = 0, lastShake = 0;
function setTilt(tx, ty) {
if (reduce.matches) return;
pending = [tx, ty];
if (!raf) raf = requestAnimationFrame(() => { raf = 0; document.documentElement.style.setProperty("--tx", pending[0].toFixed(3)); document.documentElement.style.setProperty("--ty", pending[1].toFixed(3)); });
}
function listenMotion() {
if (motionOn) return; motionOn = true;
const c = (n) => Math.max(-1, Math.min(1, n));
window.addEventListener("deviceorientation", (e) => { if (e.gamma == null) return; setTilt(c(e.gamma / 25), c((e.beta - 45) / 25)); });
window.addEventListener("devicemotion", (e) => {
const a = e.accelerationIncludingGravity; if (!a || a.x == null) return;
motionSeen = true;
const mag = Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z);
const L = S.liveWalk; if (L && L.src === "motion" && Date.now() >= L.pairedAt) stepDetect(mag);
if (mag > 24 && Date.now() - lastShake > 1400 && !(L && L.src === "motion")) shake();
});
}
if (!needsMotionPermission()) listenMotion();
window.addEventListener("pointermove", (e) => { if (e.pointerType !== "mouse") return; const c = (n) => Math.max(-1, Math.min(1, n)); setTilt(c((e.clientX / window.innerWidth - 0.5) * 2), c((e.clientY / window.innerHeight - 0.5) * 2)); });
function buildSky() {
const sky = document.getElementById("sky"); if (!sky || sky.childElementCount) return;
let html = "";
for (let j = 0; j < 46; j++) {
const x = (rnd("sx" + j) * 100).toFixed(2), y = (rnd("sy" + j) * 100).toFixed(2), r = (0.6 + rnd("sr" + j) * 1.2).toFixed(2);
const dur = (2.2 + rnd("sd" + j) * 4).toFixed(1), del = (-rnd("so" + j) * 6).toFixed(1);
html += `<i style="left:${x}%;top:${y}%;width:${r}px;height:${r}px;animation-duration:${dur}s;animation-delay:${del}s"></i>`;
}
sky.innerHTML = html;
}
function shake() {
if (reduce.matches) return;
lastShake = Date.now();
document.body.classList.remove("shaking"); void document.body.offsetWidth; document.body.classList.add("shaking");
clearTimeout(shake.t); shake.t = setTimeout(() => document.body.classList.remove("shaking"), 1600);
}
/* ------------------------------------------------------------------ */
/* Apple Health bridge, ticking clock, startup                          */
/* ------------------------------------------------------------------ */
function applyHealth(mi) {
const k = dayKey(now()), before = S.health[k] || 0;
S.health[k] = Math.max(before, mi);
countHere(S.health[k] - before);
save();
if (live()) refresh();
return mi;
}
function parseNum(txt) {
const t = String(txt).replace(/[   ](?=\d{3}(?!\d))/g, "");
const thousands = t.match(/\d{1,3}(?:,\d{3})+(?:\.\d+)?/);
if (thousands) return parseFloat(thousands[0].replace(/,/g, ""));
const m = t.match(/\d+(?:[.,]\d+)?/);
return m ? parseFloat(m[0].replace(",", ".")) : NaN;
}
function readHealthValue(txt, hint) {
const v = parseNum(txt);
if (!isFinite(v) || v < 0) return null;
if (hint === "steps" || /step/i.test(txt) || v > 150) return { mi: milesFor(v), steps: Math.round(v) };
if (v > 150) return null;
return { mi: (hint || unit()) === "km" ? v / KM : v };
}
const healthMsg = (r) => (r.steps ? `Apple Health: ${fmtSteps(r.steps)} steps, ${fmt(r.mi)} ${unit()} today.` : `Apple Health: ${fmt(r.mi)} ${unit()} today, about ${fmtSteps(stepsFor(r.mi))} steps.`);
async function tryAdmin(code) {
if (!S.onboarded) { openAdminDoor(code); return false; }
if (!live()) { ui.pendingAdmin = String(code).trim(); toast("Start walking first, and admin turns on as soon as you've joined."); return false; }
try {
const api = await API();
if (await api.claimAdmin(String(code).trim())) { S.admin = true; setView("admin"); toast("Admin is on. Tap the pill at the bottom to switch views."); render(); return true; }
} catch (err) { /* offline */ }
toast("That code didn't work.");
return false;
}
function readAdminHash() {
const m = location.hash.match(/admin=([^&]+)/); if (!m) return;
history.replaceState(null, "", location.pathname + location.search);
tryAdmin(decodeURIComponent(m[1]));
}
function readHealthHash() {
const m = location.hash.match(/health=([^&]+)/); if (!m) return;
const hint = (location.hash.match(/(?:unit|type)=(km|mi|steps)/) || [])[1];
const r = readHealthValue(decodeURIComponent(m[1]), hint);
history.replaceState(null, "", location.pathname + location.search);
if (!r) return;
applyHealth(r.mi);
if (S.onboarded) toast(healthMsg(r));
}
function tick(silent) {
const w = S.walk; if (!w) return;
if (live()) {
if (w.status === "holding" && now() >= w.holdUntil) { w.after = null; w.status = "handoff"; save(); }
if (!silent && ["cabinet", "together"].includes(route.name) && !ui.sheet) softRender();
return;
}
if (w.status === "waiting" && Date.now() >= w.matchAt) { matchElsewhere(); save(); }
if (w.status === "holding" && now() >= w.holdUntil) {
const last = (w.history || [])[w.history.length - 1];
if (last && hash(last.name + w.holdUntil) < 0.4) { w.them = { name: last.name, pace: last.pace, since: now() }; w.status = "active"; toast(`${last.name} is back on the road.`); }
else w.status = "handoff";
save();
}
if (w.them && w.status === "active") {
const tn = themName(), t = Date.now();
if (!S.pairNodNext) S.pairNodNext = t + (120 + Math.random() * 360) * 1000;
const got = todayNods().filter((n) => n.pair && n.from === "them").length;
const cap = 1 + Math.floor(hash(dayKey(now()) + tn) * 2);
if ((S.pairNodBack && t >= S.pairNodBack && got < NOD_LIMIT) || (t >= S.pairNodNext && got < cap)) {
S.pairNodBack = 0; S.pairNodNext = t + (600 + Math.random() * 1800) * 1000;
logNod("them", tn, { pair: true }); showNodIn(`${tn} nodded at you.`);
}
}
if (!silent && ["cabinet", "together"].includes(route.name) && !ui.sheet) { route.keepScroll = true; render(); route.keepScroll = false; }
}
darkQuery.addEventListener("change", () => { if (S.dayNight === "auto") { route.keepScroll = true; render(); route.keepScroll = false; } });
if (!WALK_NOW && S.liveWalk) { S.liveWalk = null; save(); }
buildSky();
readHealthHash();
readAdminHash();
window.addEventListener("hashchange", () => { readHealthHash(); readAdminHash(); render(); });
setInterval(updateLive, 1000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { readHealthHash(); tick(); refresh(); if (S.liveWalk) requestWake(); } });
setInterval(walkLoop, 1000);
setInterval(tick, 15000);
setInterval(() => { if (!document.hidden) refresh(); }, 30000);
render();
if (/[?&#](code|error)=/.test(location.search + location.hash)) finishSignIn();
else if (live()) refresh();
if (LIVE) loadProviders();
else if (S.walk && S.walk.status === "waiting") setTimeout(tick, Math.max(0, S.walk.matchAt - Date.now()) + 50);
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
