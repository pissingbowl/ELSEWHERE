// Sandbox: the admin's test walkers, kept on this phone so the admin can switch between them.
// A test walker is a real account on the real server, flagged as a test (see the sandbox migration), so it walks,
// pairs, nods and finishes legs exactly like anyone else, but only ever with other test walkers.
// Switching swaps the four things that make this phone "someone": its walk, its account, its session and its sign-in.
// The admin's own walk is set aside untouched and comes back with "Back to my own walk".
const BOX = "elsewhere.sandbox";
const WALK = "longwalk.v1", ACCT = "longwalk.acct", AUTH = "longwalk.auth", SIGNIN = "elsewhere.signin";
const REAL = [WALK, ACCT, AUTH, SIGNIN];
const DAY = 86400000;

const read = () => { try { const b = JSON.parse(localStorage.getItem(BOX) || "null"); if (b && Array.isArray(b.profiles)) return b; } catch (err) { /* start over */ } return { home: null, current: null, profiles: [] }; };
const write = (b) => { if (!b.current && !b.profiles.length) localStorage.removeItem(BOX); else localStorage.setItem(BOX, JSON.stringify(b)); };
const setOrRemove = (k, v) => (v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v));

export const profiles = () => read().profiles;
export const current = () => { const b = read(); return (b.current && b.profiles.find((p) => p.id === b.current)) || null; };

export function add(p) {
  const b = read();
  b.profiles.push({ id: p.id, email: p.email, password: p.password, name: p.name, walk: null });
  write(b);
}

// Become a test walker. From the admin's own walk, set it aside first; from another test walker, keep theirs.
export function become(id) {
  const b = read(), next = b.profiles.find((p) => p.id === id);
  if (!next || b.current === id) return;
  const cur = b.current && b.profiles.find((p) => p.id === b.current);
  if (cur) cur.walk = localStorage.getItem(WALK);
  else { b.home = {}; for (const k of REAL) b.home[k] = localStorage.getItem(k); }
  localStorage.setItem(ACCT, JSON.stringify({ email: next.email, password: next.password }));
  localStorage.removeItem(AUTH);
  localStorage.removeItem(SIGNIN);
  setOrRemove(WALK, next.walk);
  b.current = id;
  write(b);
  location.reload();
}

// Back to the admin's own walk, exactly as it was left.
export function goHome(dropCurrent = false) {
  const b = read();
  const cur = b.current && b.profiles.find((p) => p.id === b.current);
  if (cur) {
    if (dropCurrent) b.profiles = b.profiles.filter((p) => p !== cur);
    else cur.walk = localStorage.getItem(WALK);
  }
  if (b.home) for (const k of REAL) setOrRemove(k, b.home[k]);
  b.home = null;
  b.current = null;
  write(b);
  location.reload();
}

// Every test walker was deleted on the server: forget them here too. Only from the admin's own walk.
export function forgetAll() { const b = read(); if (!b.current) { b.profiles = []; write(b); } }
export function keepOnly(ids) {
  const b = read(), keep = new Set(ids);
  b.profiles = b.profiles.filter((p) => keep.has(p.id) || p.id === b.current);
  write(b);
}

// Days pass: every date a test walker's phone keeps moves back, as the server's did.
const pad = (n) => String(n).padStart(2, "0");
const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const backKey = (k, days) => { const t = Date.parse(`${k}T12:00:00`); return Number.isFinite(t) ? dayKey(t - days * DAY) : k; };
export function shiftWalk(S, days) {
  if (!S) return S;
  const ms = days * DAY, num = (v) => (typeof v === "number" && v > 0 ? v - ms : v);
  for (const e of S.log || []) { e.at = num(e.at); e.day = dayKey(e.at); }
  if (S.health) { const h = {}; for (const k in S.health) h[backKey(k, days)] = S.health[k]; S.health = h; }
  for (const id in S.seen || {}) if (S.seen[id]) S.seen[id].at = num(S.seen[id].at);
  for (const n of S.nodLog || []) n.at = num(n.at);
  S.nodSeenAt = num(S.nodSeenAt);
  if (S.here) S.here.since = num(S.here.since);
  const w = S.walk;
  if (w) {
    w.startedAt = num(w.startedAt);
    w.holdUntil = num(w.holdUntil);
    if (w.them) w.them.since = num(w.them.since);
    if (w.intro) w.intro.at = num(w.intro.at);
    if (w.after) {
      w.after.until = num(w.after.until);
      if (w.after.end) { const t = Date.parse(w.after.end); if (Number.isFinite(t)) w.after.end = new Date(t - ms).toISOString(); }
    }
  }
  return S;
}
// The test walkers set aside on this phone move back too, so whoever you switch to next is in step.
export function shiftStored(days) {
  const b = read();
  for (const p of b.profiles) {
    if (p.id === b.current || !p.walk) continue;
    try { p.walk = JSON.stringify(shiftWalk(JSON.parse(p.walk), days)); } catch (err) { /* leave it */ }
  }
  write(b);
}
// Closes the admin account on this device: its sign-in, its walk and the test walkers it made here are forgotten,
// and the device is back at the welcome screen. The accounts themselves stay on the server.
export function closeDoor() {
  for (const k of REAL) localStorage.removeItem(k);
  localStorage.removeItem(BOX);
  location.reload();
}
