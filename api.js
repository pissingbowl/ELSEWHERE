import { createClient } from "./vendor/supabase.js";
const URL = "https://xsqcdpjitpxzsvzvrqbx.supabase.co";
const KEY = "sb_publishable_io7OCBBUouQ2SbK19IfEDw_ZexVS7AA";
const ACCT = "longwalk.acct";
// The version of the Terms and Privacy Policy a walker agrees to when they start. Bump it when either changes.
export const TERMS = "2026-12-04";
// Sign-in with Apple, Google or Facebook, or a code sent by email. Each shows only once it is switched on in Supabase,
// so the app reads that list from Supabase rather than from this file.
// Email codes also need a mail service that can reach real inboxes (see docs/LAUNCH-CHECKLIST.md); until then they stay off.
export const EMAIL_CODES = false;
const SIGNIN = "elsewhere.signin";
const sb = createClient(URL, KEY, {
auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "longwalk.auth", flowType: "pkce" }
});
export const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (err) { return "UTC"; } };
const account = () => { try { return JSON.parse(localStorage.getItem(ACCT) || "null"); } catch (err) { return null; } };
export const hasAccount = () => !!account() || !!localStorage.getItem(SIGNIN);
// How this phone signs in: "phone" for an account kept on this phone, or the provider's name.
export const signedInWith = () => (account() ? "phone" : localStorage.getItem(SIGNIN) || null);
export class Gone extends Error {}
// Signed in with a provider, but the session has ended: sign in again to pick the walk back up.
export class SignedOut extends Error {}
// Signed in, but this person has no walk yet: they confirm they're an adult and agree to the Terms first.
export class NeedsAge extends Error {}
async function session() {
const { data } = await sb.auth.getSession();
const acct = account();
// A session for someone other than this phone's account (a switch between test walkers): sign in as the account.
if (data.session && !(acct && data.session.user && data.session.user.email !== acct.email)) return data.session;
if (!acct && localStorage.getItem(SIGNIN)) throw new SignedOut("signed out");
if (!acct) throw new Gone("no account on this phone");
const { data: d, error } = await sb.auth.signInWithPassword(acct);
if (error) {
if (error.code === "invalid_credentials") throw new Gone("account removed");
throw error;
}
return d.session;
}
async function rpc(name, args) {
await session();
const { data, error } = await sb.rpc(name, args);
if (error) {
if (/adults only/.test(error.message || "")) throw new NeedsAge("adults only");
throw error;
}
return data;
}
// Which sign-in options to show. Supabase lists the providers that are switched on.
let providerList = null;
export async function providers() {
if (providerList) return providerList;
try {
const res = await fetch(`${URL}/auth/v1/settings`, { headers: { apikey: KEY } });
const ext = res.ok ? (await res.json()).external || {} : {};
providerList = ["apple", "google", "facebook"].filter((p) => ext[p] === true);
if (EMAIL_CODES && ext.email === true) providerList.push("email");
} catch (err) { providerList = []; }
return providerList;
}
// Where a provider sends the walker back to: this same page, without anything after it.
const back = () => location.origin + location.pathname;
// Leave for Apple, Google or Facebook. They come back to this page with a one-time code that finishRedirect() exchanges.
export async function signInWith(provider) {
const { error } = await sb.auth.signInWithOAuth({ provider, options: { redirectTo: back() } });
if (error) throw error;
}
// Add Apple, Google or Facebook to an account kept on this phone, so the walk can be found again on another phone.
export async function linkProvider(provider) {
await session();
const { error } = await sb.auth.linkIdentity({ provider, options: { redirectTo: back() } });
if (error) throw error;
}
export async function emailCode(email) {
const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: back() } });
if (error) throw error;
}
export async function verifyEmailCode(email, token) {
const { error } = await sb.auth.verifyOtp({ email, token, type: "email" });
if (error) throw error;
localStorage.setItem(SIGNIN, "email");
}
// After a provider sends the walker back: exchange the one-time code for a session and tidy the address bar.
// Returns null when the page wasn't a return from sign-in, or { ok, provider, error }.
export async function finishRedirect() {
const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.replace(/^#/, ""));
const code = q.get("code"), err = q.get("error_description") || h.get("error_description") || q.get("error") || h.get("error");
if (!code && !err) return null;
history.replaceState(null, "", back());
if (err) return { ok: false, error: err };
const { data, error } = await sb.auth.exchangeCodeForSession(code);
if (error) return { ok: false, error: error.message };
const ids = (data.user && data.user.identities) || [];
const newest = ids.slice().sort((a, b) => Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0))[0];
const provider = (newest && newest.provider) || (data.user && data.user.app_metadata && data.user.app_metadata.provider) || "email";
if (!account()) localStorage.setItem(SIGNIN, provider);
return { ok: true, provider };
}
// The sign-ins this account can use on another phone.
export async function linked() {
await session();
const { data } = await sb.auth.getUserIdentities();
return ((data && data.identities) || []).map((i) => i.provider).filter((p) => p !== "email" || !account());
}
export async function signOut() {
await sb.auth.signOut({ scope: "local" }).catch(() => {});
forget();
}
export async function join(name) {
const res = await fetch(`${URL}/functions/v1/join`, {
method: "POST", headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify({ adult: true })
});
if (res.status === 429) throw new Error("busy");
if (!res.ok) throw new Error("join failed");
const { email, password } = await res.json();
localStorage.setItem(ACCT, JSON.stringify({ email, password }));
await rpc("ensure_walker", { terms: TERMS });
// A name someone took while this walker was signing up: leave them unpaired and let them pick again.
if (name && (await keepName(name)) === "taken") return "taken";
await rpc("request_pair");
}
const keepName = (name) => setTrailName(name).then(() => null, (err) => (/trail name taken/.test((err && err.message) || "") ? "taken" : null));
// Five names no walker has yet, offered before sign-in.
export async function trailNameChoices() {
const { data, error } = await sb.rpc("trail_name_choices");
if (error) throw error;
return data || [];
}
export const requestPair = () => rpc("request_pair");
// The name the walker picked from five. Changes only between legs.
export const setTrailName = (name) => rpc("set_trail_name", { name });
// Start the walk for whoever is signed in: an account kept on this phone, or one signed in with a provider.
// agreed: they confirmed they're 18 or older and agreed to the Terms on this visit.
export async function start(agreed, name) {
if (account()) return name ? keepName(name) : null;
const { data } = await sb.auth.getSession();
if (!data.session) { if (!agreed) throw new SignedOut("not signed in"); return join(name); }
await rpc("ensure_walker", agreed ? { terms: TERMS, adult: true } : {});
return name ? keepName(name) : null;
}
export async function state() {
let st = await rpc("my_state", { tz: zone() });
if (!st.walker && !account()) throw new NeedsAge("no walk yet");
if (!st.walker) { await rpc("ensure_walker", { terms: TERMS }); await rpc("request_pair"); st = await rpc("my_state", { tz: zone() }); }
else if (!st.pair && !st.waiting && !st.last_pair) { await rpc("request_pair"); st = await rpc("my_state", { tz: zone() }); }
// While waiting, look for a Trailmate again every ten minutes the app is open, so two walkers who are
// both in the line (for example one who just came back after a week away) still find each other.
else if (st.waiting && !st.pair && Date.now() - lineTryAt > 600000) {
lineTryAt = Date.now();
await rpc("request_pair"); st = await rpc("my_state", { tz: zone() });
}
return st;
}
let lineTryAt = 0;
export const totals = () => rpc("community_totals");
export const sendNod = () => rpc("send_nod", { tz: zone() });
export const logMiles = (day, miles) => rpc("log_miles", { walk_day: day, total_miles: Math.round(miles * 100) / 100 });
export const setResting = (on) => { lineTryAt = 0; return rpc("set_resting", { on_rest: !!on }); };
export const setCountSolo = (on) => rpc("set_count_solo", { on_solo: !!on });
export const leaveQueue = () => rpc("leave_queue");
export const finishLeg = (line) => rpc("finish_leg", { line: line == null ? null : line });
export const startNewWalk = () => rpc("start_new_walk");
export const claimAdmin = (code) => rpc("claim_admin", { code });
// Everything the server holds about this walker, for "Download my data".
export const myData = () => rpc("my_data");
// Reporting a Trailmate also ends the leg, and the two are never paired again.
export const reportTrailmate = (reason, note) => rpc("report_trailmate", { reason, note: note || null });
export const adminReports = (all) => rpc("admin_reports", { include_closed: !!all });
export const closeReport = (id, outcome) => rpc("admin_close_report", { report_id: id, outcome });
// Finishing a leg by mistake: the walker who finished can undo it for ten minutes.
export const undoFinishLeg = () => rpc("undo_finish_leg");
// Support: find a finished leg by either trail name and put the pair back together. Both are logged.
export const adminFindLegs = (name) => rpc("admin_find_legs", { name });
export const adminDashboard = (tests) => rpc("admin_dashboard", { include_tests: !!tests });
export const adminReconnect = (pairId, note) => rpc("admin_reconnect", { pair_id: pairId, note: note || null });
// Postcards kept on the account. Saving only adds: the first save of a postcard wins.
export const savePostcards = (cards) => rpc("save_postcards", { cards });
export const myPostcards = () => rpc("my_postcards");
export async function deleteAccount() {
await rpc("delete_my_account");
await sb.auth.signOut({ scope: "local" }).catch(() => {});
forget();
}
export function forget() {
stopNods();
localStorage.removeItem(ACCT);
localStorage.removeItem(SIGNIN);
localStorage.removeItem("longwalk.auth");
}
let channel = null, channelPair = null;
export async function listenNods(pairId, onNod) {
if (channelPair === pairId) return;
stopNods();
if (!pairId) return;
await session();
channelPair = pairId;
channel = sb.channel(`nods-${pairId}`)
.on("postgres_changes", { event: "INSERT", schema: "public", table: "nods", filter: `pair_id=eq.${pairId}` }, (p) => onNod(p.new))
.subscribe();
}
export function stopNods() {
if (channel) sb.removeChannel(channel);
channel = null; channelPair = null;
}
// Walk now: a live walk with whoever else is out. The server pairs, counts and caps nods; the app sends
// its step count every few seconds and draws what comes back.
export const walkNowStart = () => rpc("walk_now_start", { tz: zone() });
export const walkNowBeat = (steps) => rpc("walk_now_beat", { steps: Math.max(0, Math.round(steps || 0)), tz: zone() });
export const walkNowRematch = () => rpc("walk_now_rematch", { tz: zone() });
export const walkNowNod = (recording) => rpc("walk_now_nod", { recording: recording || null, tz: zone() });
export const walkNowRecorded = () => rpc("walk_now_recorded", { tz: zone() });
export const walkNowEnd = (steps) => rpc("walk_now_end", { steps: steps == null ? null : Math.max(0, Math.round(steps)), tz: zone() });
export const walkNowShare = (walk, share) => rpc("walk_now_share", { walk, share: !!share });
export const walkNowStatus = () => rpc("walk_now_status");
// Sandbox (admins only): test walkers that pair only with each other and never count toward everyone's totals.
export async function sandboxWalker() {
const s = await session();
const res = await fetch(`${URL}/functions/v1/sandbox-walker`, {
method: "POST", headers: { "Content-Type": "application/json", apikey: KEY, Authorization: `Bearer ${s.access_token}` }, body: "{}"
});
if (res.status === 429) throw new Error("full");
if (!res.ok) throw new Error("sandbox failed");
return res.json();
}
// The admin door: the admin code opens the one admin account on this device, in place of a walk of its own.
// Only from the welcome screen, so it never replaces a walk already on this device.
export async function adminDoor(code) {
const res = await fetch(`${URL}/functions/v1/admin-door`, {
method: "POST", headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify({ code: String(code || "").trim() })
});
if (res.status === 429) throw new Error("busy");
if (res.status === 403) throw new Error("code");
if (!res.ok) throw new Error("door failed");
const { email, password, name } = await res.json();
localStorage.removeItem("longwalk.auth"); localStorage.removeItem(SIGNIN);
localStorage.setItem(ACCT, JSON.stringify({ email, password }));
return { name };
}
export const sandboxWalkers = () => rpc("sandbox_walkers");
export const sandboxPassDays = (days) => rpc("sandbox_pass_days", { days });
export const sandboxClear = () => rpc("sandbox_clear");
