// Changes to app.js since the copy carried over from the last release. build.mjs applies them to dist/app.js,
// and the same list was applied to the readable source, so the two stay in step.
// Each entry: the text to find, the text to put in its place, and how many times the text should appear.

export const APP_PATCHES = [
  // Tab pages show the tabs twice: a row under the header, and the fixed bar at the bottom.
  ["const keeperTag = () =>", `// Tab pages show the tabs twice: this row under the header, and the fixed bar at the bottom.
const topTabs = (active) => tabs(active).replace('<nav class="tabs"', '<nav class="tabs tabs-top"');
const keeperTag = () =>`],
  ['${icon("gear", 20)}</button></header>', '${icon("gear", 20)}</button></header>${topTabs("cabinet")}'],
  ['POSTCARDS</span></header>', 'POSTCARDS</span></header>${topTabs("journal")}'],
  ['<span class="mono">DAY ${d}</span></header>', '<span class="mono">DAY ${d}</span></header>${topTabs("together")}'],
  ['<span class="mono">FRIENDS</span></header>', '<span class="mono">FRIENDS</span></header>${topTabs("friends")}'],
  ['" OF 3"}</span></header>', '" OF 3"}</span></header>${topTabs("friends")}'],

  // Brand A: the trail mark and wordmark on the welcome and upgrade screens.
  ["function vesselSVGStatic() {", `// The brand mark: two walkers joined by a dotted smile.
const trailMark = () => '<svg class="trail-mark" width="240" height="50" viewBox="0 0 240 50" aria-hidden="true"><path d="M12 11 C 72 52, 168 52, 228 11" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="1 9"/><circle cx="12" cy="11" r="9" fill="#FF5A1F"/><circle cx="228" cy="11" r="9" fill="#3D8BFF"/></svg>';
// Safari tints its toolbar with theme-color, so it follows the ground the page is showing.
const THEME_COLORS = { plates: "#FFFFFF", stars: "#2E3984", jars: "#FFF3DC", medals: "#EAF3FF", snow: "#EAF5FF", gumballs: "#FFEFF6", holo: "#F3EFFF", pixels: "#EAFBF1", aquarium: "#E5F8FF", topo: "#FFF7D6", ornaments: "#FFF1EC", lava: "#FFF2E8", kites: "#E9F7FF", boats: "#E7F8F8", garden: "#F2FBE8", hourglass: "#FFF6E6" };
function syncThemeColor() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", document.querySelector(".trail-mark") ? "#FFD23F" : THEME_COLORS[look()] || "#FFFFFF");
}
function vesselSVGStatic() {`],
  ['<div class="ob-art">${vesselSVGStatic()}</div>', '<div class="ob-art">${trailMark()}</div>', 2],
  ['<p class="mono accent">LIMINAL ODDITIES</p><h1 class="display">Elsewhere</h1>', '<h1 class="wordmark">elsewhere</h1>'],
  ['<p class="lead">Somewhere else, someone is walking too. For a year,', '<p class="welcome-line">Somewhere else, someone is walking too.</p><p class="lead">For a year,'],
  ["app.innerHTML = out;", "app.innerHTML = out; syncThemeColor();"],

  // Beta: test miles on the Cabinet, so friends can try the walk before the App Store version reads Apple Health.
  ["const LIVE = true;", `const LIVE = true;
// Beta testers can add made-up miles from the Cabinet. Set to false for the App Store build.
const BETA = true;`],
  ['data-act="paste">Update from Apple Health</button></div>', 'data-act="paste">Update from Apple Health</button></div>${betaCard()}'],
  ["// The brand mark: two walkers joined by a dotted smile.", `// The beta card: made-up miles count like real ones, and your Trailmate sees them on their next refresh.
const betaCard = () => (BETA && live() ? '<div class="card beta"><span class="mono">BETA · TEST MILES</span><p>Until Elsewhere reads Apple Health on its own, add made-up miles to try the walk. Your Trailmate sees them just like real ones.</p><div class="tools">' + [0.5, 1, 3].map((n) => '<button class="pill" data-act="betaadd" data-mi="' + n + '">+' + n + ' ' + unit() + '</button>').join("") + '</div></div>' : "");
// The brand mark: two walkers joined by a dotted smile.`],
  ['case "add": logMiles(', `case "betaadd": { const n = parseFloat(b.dataset.mi); logMiles(n / (S.units === "km" ? KM : 1)); save(); toast("Added " + n + " " + unit() + ". Your Trailmate sees it on their next refresh."); render(); if (live()) refresh(); break; }
    case "add": logMiles(`],

  // Wording: numbers say what they measure, and nothing ranks one walker or pair above another.
  [" on your best day`]", ", the most you've walked in a day`]"],
  [" on your best day together`]", ", the most you've walked together in a day`]"],
  [" on your best day together</span>", ", the most you've walked together in a day</span>"],
  [" each carried the pair</span>", " each walked farther</span>"],
  ["If only your steps counted, about", "Counting just your steps, about"],

  // The next-leg decision stays open: Together shows it until a new Trailmate arrives, and the choice screen can be reopened.
  ["function viewHandoff() {", `// The next-leg decision stays open until a new Trailmate arrives. Together shows where it stands, and the choice screen can be reopened to change it.
const nextLegChoice = () => (S.walk.status === "holding" ? "hold" : S.walk.status === "alone" ? "alone" : "welcome");
const choiceOn = (c) => (nextLegChoice() === c ? " on" : "");
// Leaving the line for a new Trailmate happens on the server, so a quiet week or walking with everyone really means nobody new joins.
const leaveLine = () => { if (S.walk.status === "waiting") API().then((api) => api.leaveQueue()).then(refresh).catch(() => toast("Elsewhere couldn't reach the trail. Try again in a moment.")); };
// A choice made on the choice screen keeps you there with the new choice highlighted, so it can be changed again at once.
const stay = (fallback, msg) => { toast(msg); if (route.name === "handoff") render(); else go(fallback); };
function nextLegCard() {
  const w = S.walk, change = '<button class="link small" data-act="go" data-to="handoff">See every choice</button>';
  if (w.status === "waiting" && S.srv && S.srv.last_pair) {
    w.lastName = w.lastName || S.srv.last_pair.partner_name;
    return '<div class="card"><span class="mono accent">FINDING YOUR NEXT TRAILMATE</span><p>You&#39;re in line, and the next walker who joins walks the next leg with you. You can change that whenever you like.</p><div class="tools"><button class="btn sm" data-act="hold">Take a week first</button><button class="btn sm" data-act="alone">Walk with everyone</button></div>' + change + '<button class="link small" data-act="sheet" data-id="report">Report or block ' + esc(w.lastName || "your last Trailmate") + '</button></div>';
  }
  if (w.status === "holding") return '<div class="card"><span class="mono accent">A QUIET WEEK</span><p>You chose a week before anyone new joins. You can change that whenever you like.</p><button class="btn primary" data-act="welcome">Welcome a new walker now</button>' + change + '</div>';
  if (w.status === "alone") return '<div class="card"><span class="mono accent">WALKING WITH EVERYONE</span><p>Your miles keep filling your cabinet and the community total.</p><button class="btn primary" data-act="welcome">Welcome a new walker</button>' + change + '</div>';
  if (w.status === "handoff") return '<button class="card banner" data-act="go" data-to="handoff"><span class="mono accent">THE NEXT LEG</span><span>Who walks the next leg with you is up to you. Tap to choose.</span></button>';
  if (w.status === "active" && w.them) return '<div class="card"><span class="mono accent">YOUR TRAILMATE</span><p>You&#39;re walking with ' + esc(w.them.name) + '. If you ever want a change, you can finish your leg, and someone new walks on with them.</p><button class="link small" data-act="sheet" data-id="finish">Finish your leg of the walk</button>' + (live() ? '<button class="link small" data-act="sheet" data-id="report">Report or block ' + esc(w.them.name) + '</button>' : '') + '</div>';
  if (w.status === "waiting") return '<div class="card"><span class="mono accent">FINDING YOUR FIRST TRAILMATE</span><p>You&#39;re in line, and the next walker who joins walks with you. Your miles already count.</p></div>';
  return "";
}
function viewHandoff() {`],
  ['S.walk.status === "handoff" ? viewHandoff() : viewCabinet()', '(["handoff", "holding", "alone"].includes(S.walk.status) || (S.walk.status === "waiting" && S.srv && S.srv.last_pair)) ? viewHandoff() : viewCabinet()'],
  ['if (live()) { afterLeg("hold", { until: now() + 7 * DAY });', 'if (live()) { leaveLine(); afterLeg("hold", { until: now() + 7 * DAY });'],
  ['case "alone": if (live()) afterLeg("alone");', 'case "alone": if (live()) { leaveLine(); afterLeg("alone"); }'],
  ['<button class="choice on" data-act="welcome">', '<button class="choice${choiceOn("welcome")}" data-act="welcome">'],
  ['<button class="choice" data-act="hold">', '<button class="choice${choiceOn("hold")}" data-act="hold">', 2],
  ['<button class="choice" data-act="alone">', '<button class="choice${choiceOn("alone")}" data-act="alone">'],
  ['w.status === "holding" ? `<div class="card banner"><span class="mono">', 'w.status === "holding" ? `<button class="card banner" data-act="go" data-to="handoff"><span class="mono">'],
  [': "Waiting for a Trailmate."}', ': S.walk.status === "holding" ? "Taking a quiet week." : "Waiting for a Trailmate."}'],
  ['+ (w.dayOffset || 0)}.</span></div>` : "";','+ (w.dayOffset || 0)}. Changed your mind? Tap to choose now.</span></button>` : "";'],
  ['${w.status === "alone" ? `<div class="card"><span class="mono accent">WALKING WITH EVERYONE</span><p>Your miles keep filling your cabinet and the community total.</p><button class="btn primary" data-act="welcome">Welcome a new walker</button></div>` : ""}', '${nextLegCard()}'],

  // Postcard celebration: new postcards play celebrate.js and wait in the Journal tab's badge until the Journal is opened.
  ["function cardOf(id) {", `// New postcards celebrate on arrival (celebrate.js), then wait in the Postcards tab's badge until it is opened.
// Postcards still flying toward the tab are left out of the badge until they land.
const inFlight = new Set();
function unreadPostcards() {
  if (S.journalSeenAt == null) S.journalSeenAt = now();
  return Object.entries(S.seen).filter(([id, s]) => cardOf(id) && !s.inherited && s.at > S.journalSeenAt && !inFlight.has(id)).length;
}
function journalBadge() { const n = unreadPostcards(); return n ? '<span class="tab-badge">' + (n > 9 ? "9+" : n) + '</span>' : ""; }
function refreshJournalBadges() {
  document.querySelectorAll('.tab[data-to="journal"]').forEach((t) => { t.querySelector(".tab-badge")?.remove(); t.insertAdjacentHTML("beforeend", journalBadge()); });
}
function postcardFor(id) {
  const c = cardOf(id), k = kindOf(id), v = shaped(id) ? hiddenAsVessel(c) : VESSELS.find((x) => x.id === (c.vessel || c.id));
  return {
    id, title: c.card[0], day: S.seen[id].day,
    kind: k === "waypoint" ? "WAYPOINT" : k === "found" ? "FOUND TOGETHER" : k === "local" ? "LOCAL POSTCARD" : "VESSEL FULL",
    art: v ? '<svg viewBox="0 0 100 100" aria-hidden="true"><path d="' + v.d + '" fill="' + (v.kind === "w" ? "var(--water)" : "var(--accent)") + '"/></svg>' : "",
    tile: k === "vessel" ? '[data-act="vessel"][data-id="' + id + '"]' : null,
  };
}
function celebratePostcards(ids) {
  ids.forEach((id) => inFlight.add(id));
  const cards = ids.map(postcardFor), land = (id) => { inFlight.delete(id); refreshJournalBadges(); };
  setTimeout(() => import("./celebrate.js").then((m) => m.celebrate(cards, {
    target: () => document.querySelector('.tabs:not(.tabs-top) .tab[data-to="journal"]'),
    arrive: land,
    open: (id) => { ids.forEach(land); go("postcard", { id }); },
    done: (n, last) => { ids.forEach(land); toast(n > 1 ? n + " postcards added to Postcards" : "Added to Postcards", last); },
  })).catch(() => { ids.forEach(land); toast("Postcard: " + cards[cards.length - 1].title, ids[ids.length - 1]); }), 60);
}
function cardOf(id) {`],
  ['if (fresh.length) { save(); const id = fresh[fresh.length - 1]; const c = cardOf(id); toast(`Postcard: ${c.card[0]}`, id); }', 'if (fresh.length) { save(); celebratePostcards(fresh); }'],
  ['${icon(id)}<span>${label}</span></button>', '${icon(id)}<span>${label}</span>${id === "journal" ? journalBadge() : ""}</button>'],
  ['case "journal": html = viewJournal(); break;', 'case "journal": S.journalSeenAt = now(); save(); html = viewJournal(); break;'],

  // The next-leg picker stays put: Together always shows where you stand, and choosing on the choice screen keeps you there.
  ['if (live()) { afterLeg("welcome"); S.walk.status = "waiting"; save(); go("cabinet");', `if (live()) { afterLeg("welcome"); S.walk.status = "waiting"; save(); stay("cabinet", "You're in line for a new Trailmate.");`],
  ['S.walk.holdUntil = S.walk.after.until; save(); go("cabinet"); break; }', 'S.walk.holdUntil = S.walk.after.until; save(); stay("cabinet", "A quiet week: nobody new joins for seven days."); break; }'],
  ['S.walk.status = "alone"; save(); go("together"); break;', 'S.walk.status = "alone"; save(); stay("together", "Walking with everyone for now."); break;'],
  ['${tn ? `<button class="link small finish-link" data-act="sheet" data-id="finish">Finish your leg of the walk</button>` : ""}', '${""}'],

  // No longer names at day 100: walker names stay the same for the whole walk, and the Together card about it is gone.
  ['(now() - w.them.since) / DAY >= 99 ? (LONG_NAMES[w.them.name] || w.them.name) : w.them.name;', 'w.them.name; // Trailmate names stay the same for the whole walk.'],
  ['w.them && (now() - w.them.since) / DAY >= 99 ? (LONG_NAMES[w.you] || w.you) : w.you;', 'w.you; // Your name stays the same for the whole walk.'],
  ['<div class="card"><span class="mono sub">AT DAY 100</span><p>${tn && togetherDays >= 100 ? "Your names grew longer. Only pairs who stay together this long ever see them." : "Your names grow longer, and only pairs who stay together that long ever see the longer names."}</p></div>', '${"" /* the day-100 longer-names card was removed */}'],
  // Save or share: every postcard can become a picture to keep (postcard-share.js). New postcards remember both trail names.
  ['const mark = (id) => { if (!S.seen[id]) { S.seen[id] = { at: now(), day: dayNumber() }; fresh.push(id); } };', 'const mark = (id) => { if (!S.seen[id]) { S.seen[id] = { at: now(), day: dayNumber(), me: youName() || null, with: themName() || null }; fresh.push(id); } };'],
  ["function keeperNote(text = ", `// The postcard page and a full vessel's page both offer the postcard as a picture to save or share.
const SHARE_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
function shareButton(id) { return S.seen[id] ? '<button class="btn primary pc-share" data-act="pcshare" data-id="' + id + '">' + SHARE_ICON + 'Save or share</button>' : ""; }
let sharing = false;
function sharePostcard(id) {
  const c = cardOf(id), seen = S.seen[id];
  if (!c || !seen || sharing) return;
  const k = kindOf(id), v = shaped(id) ? hiddenAsVessel(c) : VESSELS.find((x) => x.id === (c.vessel || c.id));
  sharing = true;
  import("./postcard-share.js").then((m) => m.openPostcardShare({
    title: c.card[0], text: S.keeper ? c.card[1] : firstSentence(c.card[1]), day: seen.day,
    kind: k === "waypoint" ? "WAYPOINT" : k === "found" ? "FOUND TOGETHER" : k === "local" ? "LOCAL POSTCARD" : "VESSEL FULL",
    d: v ? v.d : "", water: !!(v && v.kind === "w"),
    names: seen.me && seen.with && !seen.inherited ? [seen.me, seen.with] : null,
  })).catch(() => toast("Elsewhere couldn't make the picture just now. Try again in a moment.")).finally(() => { sharing = false; });
}
function keeperNote(text = `],
  ['case "postcard": go("postcard", { id }); break;', `case "postcard": go("postcard", { id }); break;
case "pcshare": sharePostcard(id); break;`],
  ['<h1 class="display sm">${esc(c.card[0])}</h1><p class="pc-text lg">${esc(S.keeper ? c.card[1] : firstSentence(c.card[1]))}</p>${S.keeper ? "" : keeperNote()}</div></main>`;', '<h1 class="display sm">${esc(c.card[0])}</h1><p class="pc-text lg">${esc(S.keeper ? c.card[1] : firstSentence(c.card[1]))}</p>${S.keeper ? "" : keeperNote()}${shareButton(id)}</div></main>`;'],
  ['${S.keeper ? "" : keeperNote()}` : `<p class="pc-text">${esc(v.blurb)}', '${S.keeper ? "" : keeperNote()}${shareButton(v.id)}` : `<p class="pc-text">${esc(v.blurb)}'],
  // Six more cabinet styles (looks.js), free to try while BETA is on, and lighter jars, medallions and night sky.
  ['import { VESSELS, WAYPOINTS, HIDDEN, DAILY, DAILY_GLYPHS, FAMILIES, NAME_FIRST, NAME_SECOND, LONG_NAMES, PARTING_LINES, RELAY_OFFERS, CITIES, FRIEND_NAMES, REACTIONS, PRICES } from "./data.js";', `import { VESSELS, WAYPOINTS, HIDDEN, DAILY, DAILY_GLYPHS, FAMILIES, NAME_FIRST, NAME_SECOND, LONG_NAMES, PARTING_LINES, RELAY_OFFERS, CITIES, FRIEND_NAMES, REACTIONS, PRICES } from "./data.js";
import { LOOKS, LOOK_MENU } from "./looks.js";`],
  ['const style = look(), full = p >= 1, water = v.kind === "w";', `const style = look(), full = p >= 1, water = v.kind === "w";
if (LOOKS[style]) return LOOKS[style].svg(v, Math.min(1, p), i, size, { fillBox, nested });`],
  ['const KEEPER_STYLES = ["jars", "medals"];', 'const KEEPER_STYLES = ["jars", "medals", ...Object.keys(LOOKS)];'],
  ['{ id: "medals", name: "Medallions", note: "Coins that flip when you shake the phone.", glyph: "M12 3a9 9 0 1 0 .01 0z M12 8a4 4 0 1 0 .01 0z" }', '{ id: "medals", name: "Medallions", note: "Coins that flip when you shake the phone.", glyph: "M12 3a9 9 0 1 0 .01 0z M12 8a4 4 0 1 0 .01 0z" }, ...LOOK_MENU'],
  ['S.style !== "daynight" && S.keeper && KEEPER_STYLES.includes(S.style)', 'S.style !== "daynight" && (S.keeper || BETA) && KEEPER_STYLES.includes(S.style)'],
  ['const dn = S.style === "daynight" || !S.keeper;', 'const dn = S.style === "daynight" || !(S.keeper || BETA);'],
  ['const on = S.keeper && S.style === s.id;', 'const on = (S.keeper || BETA) && S.style === s.id;'],
  ['if (id !== "daynight" && !S.keeper) {', 'if (id !== "daynight" && !(S.keeper || BETA)) {'],
  ['<p class="sub small more">Dozens more Keeper styles arrive through the year.</p>', '<p class="sub small more">${BETA ? "Every style is free to try during the beta. " : ""}Dozens more Keeper styles arrive through the year.</p>'],
  ['({ jars: "SEALED", stars: "FULL", plates: "COMPLETE", medals: "EARNED" }[look()])', '({ jars: "SEALED", stars: "FULL", plates: "COMPLETE", medals: "EARNED" }[look()] || (LOOKS[look()] || {}).done || "FULL")'],
  ['<circle cx="50" cy="50" r="49" fill="#0F131B" stroke="#1A202B"/>', '<circle cx="50" cy="50" r="49" fill="#283376" stroke="#5865B8"/>'],
  ['stroke="#252C3A" stroke-width="0.9"', 'stroke="#5A66B5" stroke-width="0.9"'],
  ['fill="#4A5366" class="twd"', 'fill="#8A93D0" class="twd"'],
  ['const color = water ? "#6FA3C8" : "#E3A94B", C = 2 * Math.PI * 46;', 'const color = water ? "#3D8BFF" : "#FFB627", C = 2 * Math.PI * 46;'],
  ['<circle cx="50" cy="50" r="40" fill="${full ? color : "#1B1F24"}"/><circle cx="50" cy="50" r="46" fill="none" stroke="#262C33" stroke-width="4"/>', '<circle cx="50" cy="50" r="40" fill="${full ? color : "#E4EAF4"}"/><circle cx="50" cy="50" r="46" fill="none" stroke="#CDD6E6" stroke-width="4"/>'],
  ['<path d="${v.d}" fill="${full ? "#111417" : "#3A414B"}"/>', '<path d="${v.d}" fill="${full ? "#14162B" : "#A3AEC4"}"/>'],
  ['const liquid = water ? "#7FB3AE" : "#D4A24C", level', 'const liquid = water ? "#4FA3FF" : "#FF8A4C", level'],
  ['fill="${full ? "#D4A24C" : "#3A3026"}"/>', 'fill="${full ? "#FFD23F" : "#D9DEE8"}" stroke="#14162B" stroke-width="1.4"/>'],
  ['<path d="M34 24H66V34H34Z" fill="#241D17" stroke="#4A3D30" stroke-width="1.2"/>', '<path d="M34 24H66V34H34Z" fill="#F4F8FF" stroke="#14162B" stroke-width="1.4"/>'],
  ['<path d="${JAR}" fill="#221B15" stroke="#4A3D30" stroke-width="1.2"/>', '<path d="${JAR}" fill="#F4F8FF" stroke="#14162B" stroke-width="1.6"/>'],
  ['<path d="${v.d}" fill="none" stroke="#E9DEC8" stroke-opacity="0.38" stroke-width="2.6"/>', '<path d="${v.d}" fill="none" stroke="#14162B" stroke-opacity="0.55" stroke-width="2.4"/>'],
  ['<path d="M22 48V80" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="3" stroke-linecap="round"/>', '<path d="${JAR}" fill="none" stroke="#14162B" stroke-width="1.6"/><path d="M22 48V80" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="3" stroke-linecap="round"/>'],
];

// Applies every patch to the text of app.js. A patch already present is skipped; a missing anchor stops the build.
export function applyAppPatches(text) {
  for (const [from, to, count = 1] of APP_PATCHES) {
    if (text.includes(to)) continue;
    const found = text.split(from).length - 1;
    if (found !== count) throw new Error(`app.js: expected ${count} of "${from.slice(0, 60)}", found ${found}`);
    text = text.split(from).join(to);
  }
  return text;
}
