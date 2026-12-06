// Admin dashboard: reads one admin-only call and lays it out. Nothing here writes to the server.
import * as api from "./api.js";
import { VESSELS, WAYPOINTS, HIDDEN, DAILY } from "./data.js";
import { LOCAL } from "./local.js";

const PAIR_MAX_MI = 500;
const JOURNEY = (() => { let at = 0; return VESSELS.filter((v) => v.mi <= PAIR_MAX_MI).map((v) => { at += v.mi; return { ...v, end: at }; }); })();
const KINDS = [["Vessels", VESSELS], ["Waypoints", WAYPOINTS], ["Daily checkpoints", DAILY], ["Found", HIDDEN], ["Local postcards", LOCAL]];
const TESTS = "elsewhere.dash.tests";

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const num = (n, d = 0) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: 0 });
const mi = (n) => num(n, 1);
const day = (s) => (s ? new Date(String(s).length === 10 ? s + "T12:00:00Z" : s).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");
const when = (s) => (s ? new Date(s).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
const ago = (s) => { const m = Math.max(0, Math.round((Date.now() - Date.parse(s)) / 60000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} hr` : `${Math.round(m / 1440)} days`; };
const full = (miles) => JOURNEY.filter((v) => v.end <= miles).length;
const filling = (miles) => { const v = JOURNEY.find((x) => x.end > miles); return v ? v.name : "All full"; };

let data = null, find = "", sortKey = "last_walked", sortDir = -1;
try { $("#tests").checked = localStorage.getItem(TESTS) === "1"; } catch (err) {}

function tiles(g) {
  const t = [["Walkers", num(g.walkers)], ["New this week", num(g.new_week)], ["Walked today", num(g.walked_today)],
    ["Miles today", mi(g.miles_today)], ["Miles, all time", mi(g.miles_total)], ["Waiting", num(g.waiting)],
    ["Active legs", num(g.active_legs)], ["Finished legs", num(g.finished_legs)], ["Resting", num(g.resting)],
    ["Nods", num(g.nods)], ["Postcards", num(g.postcards)], ["Open blocks", num(g.open_blocks)],
    ["Quiet 14+ days", num(g.quiet)], ["Held from the line", num(g.held)]];
  return `<div class="tiles">${t.map(([k, v]) => `<div class="tile"><b>${v}</b><span>${k}</span></div>`).join("")}</div>`;
}

function chart(days) {
  const top = Math.max(1, ...days.map((d) => Number(d.miles)));
  const cols = days.map((d) => `<div class="col" title="${esc(day(d.day))}: ${mi(d.miles)} mi, ${d.walkers} walked, ${d.joined} joined"><div class="fill" style="height:${(Number(d.miles) / top) * 100}%"></div></div>`).join("");
  const joined = days.reduce((a, d) => a + Number(d.joined), 0), walked = days.reduce((a, d) => a + Number(d.miles), 0);
  return `<div class="chart">${cols}</div><div class="axis"><span>${esc(day(days[0].day))}</span><span>${esc(day(days[days.length - 1].day))}</span></div>
<p class="sub">${mi(walked)} miles in 30 days, ${num(joined)} joined. Hover a day for its numbers.</p>`;
}

const COLS = [["name", "Trail name"], ["miles_walk", "Miles this walk", 1], ["miles", "Miles, all time", 1], ["days", "Days walked", 1],
  ["last_walked", "Last walked"], ["trailmate", "Trailmate"], ["legs", "Legs", 1], ["postcards", "Postcards", 1], ["joined_at", "Joined"]];
function walkers(list) {
  const q = find.trim().toLowerCase();
  const rows = list.filter((w) => !q || String(w.name).toLowerCase().includes(q) || String(w.trailmate || "").toLowerCase().includes(q));
  rows.sort((a, b) => { const x = a[sortKey], y = b[sortKey]; if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === "number" ? x - y : String(x).localeCompare(String(y))) * sortDir; });
  const state = (w) => w.trailmate ? esc(w.trailmate) : w.waiting ? `<span class="sub">Waiting ${w.solo ? "(walking alone)" : "(at mile zero)"}</span>` : `<span class="sub">None</span>`;
  const tags = (w) => `${w.admin ? `<span class="tag on">ADMIN</span>` : w.test ? `<span class="tag">TEST</span>` : ""}${w.resting ? `<span class="tag">RESTING</span>` : ""}${w.quiet ? `<span class="tag on">QUIET</span>` : ""}`;
  return `<input class="find" id="find" placeholder="Find a trail name" value="${esc(find)}">
<div class="scroll"><table><thead><tr>${COLS.map(([k, l, n]) => `<th data-sort="${k}" class="${n ? "num" : ""}">${l}${sortKey === k ? (sortDir < 0 ? " ↓" : " ↑") : ""}</th>`).join("")}</tr></thead><tbody>
${rows.map((w) => `<tr class="${w.test ? "test" : ""}"><td>${esc(w.name)}${tags(w)}</td><td class="num">${mi(w.miles_walk)}</td><td class="num">${mi(w.miles)}</td><td class="num">${num(w.days)}</td>
<td>${esc(day(w.last_walked)) || `<span class="sub">Not yet</span>`}</td><td>${state(w)}</td><td class="num">${num(w.legs)}</td><td class="num">${num(w.postcards)}</td><td>${esc(day(w.joined_at))}</td></tr>`).join("") || `<tr><td colspan="9" class="sub">No one matches.</td></tr>`}
</tbody></table></div>`;
}

function legs(list) {
  const end = (l) => l.active ? `<span class="tag on">WALKING</span>` : `Ended ${esc(day(l.ended_at))}${l.ended_by ? ` by ${esc(l.ended_by)}` : ""}${l.parting ? ", with a parting line" : ""}`;
  return `<div class="scroll"><table><thead><tr><th>Trailmates</th><th class="num">Miles together</th><th class="num">Vessels full</th><th>Filling now</th><th class="num">Nods</th><th>Started</th><th>Now</th></tr></thead><tbody>
${list.map((l) => `<tr><td>${esc(l.a_name)} &amp; ${esc(l.b_name)}${l.blocked ? `<span class="tag on">BLOCKED</span>` : ""}</td><td class="num">${mi(l.miles)}</td><td class="num">${full(Number(l.miles))} of ${JOURNEY.length}</td>
<td>${esc(filling(Number(l.miles)))}</td><td class="num">${num(l.nods)}</td><td>${esc(day(l.started_at))}</td><td>${end(l)}</td></tr>`).join("") || `<tr><td colspan="7" class="sub">No legs yet.</td></tr>`}
</tbody></table></div><p class="sub">Miles together counts each Trailmate's days from when their miles started counting toward this leg, in UTC days, so it can differ a little from what the phones show.</p>`;
}

function checkpoints(counts) {
  const known = new Set();
  const groups = KINDS.map(([label, list]) => {
    const got = list.filter((c) => counts[c.id]).map((c) => { known.add(c.id); return [c.name, counts[c.id]]; }).sort((a, b) => b[1] - a[1]);
    return `<h3>${label} <span class="sub">${got.length} of ${list.length} reached</span></h3>${got.length ? `<div class="cards">${got.map(([n, c]) => `<span>${esc(n)}<b>${num(c)}</b></span>`).join("")}</div>` : `<p class="sub">None yet.</p>`}`;
  }).join("");
  const other = Object.keys(counts).filter((id) => !known.has(id));
  return groups + (other.length ? `<p class="sub">Also saved: ${other.map(esc).join(", ")}.</p>` : "") + `<p class="sub">Each number is how many walkers hold that postcard.</p>`;
}

function people(d) {
  const wait = d.waiting.length ? `<ul>${d.waiting.map((w) => `<li>${esc(w.name)}, waiting ${esc(ago(w.since))}${w.resting ? ", resting, so held from the line" : w.held ? `, last seen ${esc(ago(w.last_seen))} ago, so held from the line until they open the app` : ""}</li>`).join("")}</ul>` : `<p class="sub">No one is waiting.</p>`;
  const blocks = d.blocks.length ? `<ul>${d.blocks.map((b) => `<li>${esc(when(b.at))}: ${esc(b.name)} was blocked${b.note ? `, with a note: “${esc(b.note)}”` : ""} <span class="tag${b.status === "open" ? " on" : ""}">${esc(String(b.status).toUpperCase())}</span></li>`).join("")}</ul>` : `<p class="sub">No blocks yet.</p>`;
  const support = d.support.length ? `<ul>${d.support.map((s) => `<li>${esc(when(s.at))}: ${esc(s.action)}${s.note ? `, ${esc(s.note)}` : ""}</li>`).join("")}</ul>` : `<p class="sub">Nothing logged.</p>`;
  const joins = d.days.filter((x) => Number(x.joined) > 0).reverse();
  const signups = joins.length ? `<ul>${joins.map((x) => `<li>${esc(day(x.day))}: ${num(x.joined)} joined</li>`).join("")}</ul>` : `<p class="sub">No one joined in the last 30 days.</p>`;
  return `<div class="grid2"><div><h3>Waiting for a Trailmate</h3>${wait}<h3>Signups, last 30 days</h3>${signups}</div>
<div><h3>Blocks</h3>${blocks}<p class="sub">Close a block from Settings in the app.</p><p class="sub">QUIET marks a paired walker who isn't resting and has logged no steps in 14 days. It's only shown here, and nothing changes for their Trailmate.</p><h3>Support log</h3>${support}</div></div>`;
}

function render() {
  const d = data;
  $("#out").innerHTML = `${tiles(d.glance)}
<h2>Miles over the last 30 days</h2>${chart(d.days)}
<h2>Walkers</h2>${walkers(d.walkers)}
<h2>Legs</h2>${legs(d.legs)}
<h2>Checkpoints and vessels reached</h2>${checkpoints(d.postcards || {})}
<h2>Blocks, support and signups</h2>${people(d)}`;
  $("#when").textContent = `Read ${when(d.at)}${d.tests ? ", test walkers included" : ""}`;
}

async function load() {
  $("#when").textContent = "Loading…";
  try {
    data = await api.adminDashboard($("#tests").checked);
    render();
  } catch (err) {
    const denied = err instanceof api.Gone || err instanceof api.SignedOut || /admin only|permission/i.test(err && err.message || "");
    $("#out").innerHTML = `<div class="err">${denied
      ? `<p><b>This page is for the admin account.</b></p><p class="sub">Open the admin account on this device first, from the Admin link on the welcome screen, then come back here.</p>`
      : `<p><b>The dashboard didn't load.</b></p><p class="sub">${esc(err && err.message || "Try again in a moment.")}</p>`}</div>`;
    $("#when").textContent = "";
  }
}

$("#reload").addEventListener("click", load);
$("#tests").addEventListener("change", (e) => { try { localStorage.setItem(TESTS, e.target.checked ? "1" : "0"); } catch (err) {} load(); });
$("#out").addEventListener("input", (e) => { if (e.target.id === "find") { find = e.target.value; const at = e.target.selectionStart; render(); const f = $("#find"); f.focus(); f.setSelectionRange(at, at); } });
$("#out").addEventListener("click", (e) => { const th = e.target.closest("th[data-sort]"); if (!th) return; const k = th.dataset.sort; sortDir = sortKey === k ? -sortDir : k === "name" || k === "trailmate" ? 1 : -1; sortKey = k; render(); });
load();
