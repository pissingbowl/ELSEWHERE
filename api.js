import { createClient } from "./vendor/supabase.js";
const URL = "https://xsqcdpjitpxzsvzvrqbx.supabase.co";
const KEY = "sb_publishable_io7OCBBUouQ2SbK19IfEDw_ZexVS7AA";
const ACCT = "longwalk.acct";
const sb = createClient(URL, KEY, {
auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: "longwalk.auth" }
});
export const zone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (err) { return "UTC"; } };
const account = () => { try { return JSON.parse(localStorage.getItem(ACCT) || "null"); } catch (err) { return null; } };
export const hasAccount = () => !!account();
export class Gone extends Error {}
async function session() {
const { data } = await sb.auth.getSession();
if (data.session) return data.session;
const acct = account();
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
if (error) throw error;
return data;
}
export async function join() {
const res = await fetch(`${URL}/functions/v1/join`, {
method: "POST", headers: { "Content-Type": "application/json", apikey: KEY }, body: JSON.stringify({ adult: true })
});
if (res.status === 429) throw new Error("busy");
if (!res.ok) throw new Error("join failed");
const { email, password } = await res.json();
localStorage.setItem(ACCT, JSON.stringify({ email, password }));
await rpc("ensure_walker");
await rpc("request_pair");
}
export async function state() {
let st = await rpc("my_state", { tz: zone() });
if (!st.walker) { await rpc("ensure_walker"); await rpc("request_pair"); st = await rpc("my_state", { tz: zone() }); }
else if (!st.pair && !st.waiting && !st.last_pair) { await rpc("request_pair"); st = await rpc("my_state", { tz: zone() }); }
return st;
}
export const totals = () => rpc("community_totals");
export const sendNod = () => rpc("send_nod", { tz: zone() });
export const logMiles = (day, miles) => rpc("log_miles", { walk_day: day, total_miles: Math.round(miles * 100) / 100 });
export const setResting = (on) => rpc("set_resting", { on_rest: !!on });
export const requestPair = () => rpc("request_pair");
export const leaveQueue = () => rpc("leave_queue");
export const finishLeg = (line) => rpc("finish_leg", { line: line == null ? null : line });
export const startNewWalk = () => rpc("start_new_walk");
export const claimAdmin = (code) => rpc("claim_admin", { code });
export async function deleteAccount() {
await rpc("delete_my_account");
await sb.auth.signOut({ scope: "local" }).catch(() => {});
forget();
}
export function forget() {
stopNods();
localStorage.removeItem(ACCT);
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
