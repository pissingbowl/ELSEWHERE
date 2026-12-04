// Elsewhere: sends "X nodded at you." to the other walker's iPhone when a nod is saved.
// NOT DEPLOYED. Called by two Database Webhooks (inserts on public.nods and public.live_nods), never by the app.
// Deploy with verify_jwt off; the webhook proves itself with the x-push-secret header instead.
//
// Secrets (Supabase > Edge Functions > Secrets), all from the Apple Developer account:
//   PUSH_HOOK_SECRET  any long random string, also set as the webhooks' x-push-secret header
//   APNS_KEY_ID       the key's ID (Certificates, Identifiers & Profiles > Keys, with Apple Push Notifications on)
//   APNS_TEAM_ID      the team ID
//   APNS_KEY          the .p8 file's contents, BEGIN/END lines included
//   APNS_TOPIC        the bundle ID, com.liminaloddities.elsewhere
//   APNS_ENV          "sandbox" for Xcode and TestFlight debug builds, "production" for TestFlight and the App Store
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

type Nod = { pair_id?: number; from_a?: boolean; sender?: string; match_id?: number | null; recording_id?: number | null };

// Who gets the notification, and what it says. Null when nobody should hear about it.
async function target(table: string, r: Nod): Promise<{ to: string; body: string } | null> {
  if (table === "nods" && r.pair_id != null) {
    const { data: p } = await db.from("pairs").select("a, b, a_name, b_name, ended_at").eq("id", r.pair_id).maybeSingle();
    if (!p || p.ended_at) return null;
    return r.from_a ? { to: p.b, body: `${p.a_name} nodded at you.` } : { to: p.a, body: `${p.b_name} nodded at you.` };
  }
  if (table === "live_nods" && r.match_id != null) {
    const { data: m } = await db.from("live_matches").select("a, b, a_name, b_name").eq("id", r.match_id).maybeSingle();
    if (!m) return null;
    return r.sender === m.a ? { to: m.b, body: `${m.a_name} nodded at you.` } : { to: m.a, body: `${m.b_name} nodded at you.` };
  }
  if (table === "live_nods" && r.recording_id != null) {
    const { data: w } = await db.from("live_walks").select("walker_id").eq("id", r.recording_id).maybeSingle();
    if (!w || w.walker_id === r.sender) return null;
    return { to: w.walker_id, body: "Someone walking with your shared walk nodded at you." };
  }
  return null;
}

// APNs wants a short-lived ES256 token; one is good for up to an hour, so it's kept and reused for 50 minutes.
let jwt = { value: "", at: 0 };
const b64url = (b: ArrayBuffer | Uint8Array | string) => {
  const bytes = typeof b === "string" ? new TextEncoder().encode(b) : new Uint8Array(b as ArrayBuffer);
  let s = ""; for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
async function apnsToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (jwt.value && now - jwt.at < 3000) return jwt.value;
  const pem = Deno.env.get("APNS_KEY")!.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", der, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const head = b64url(JSON.stringify({ alg: "ES256", kid: Deno.env.get("APNS_KEY_ID") }));
  const claims = b64url(JSON.stringify({ iss: Deno.env.get("APNS_TEAM_ID"), iat: now }));
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(`${head}.${claims}`));
  jwt = { value: `${head}.${claims}.${b64url(sig)}`, at: now };
  return jwt.value;
}

async function send(token: string, body: string): Promise<"ok" | "gone" | "error"> {
  const host = Deno.env.get("APNS_ENV") === "production" ? "api.push.apple.com" : "api.sandbox.push.apple.com";
  const res = await fetch(`https://${host}/3/device/${token}`, {
    method: "POST",
    headers: {
      authorization: `bearer ${await apnsToken()}`,
      "apns-topic": Deno.env.get("APNS_TOPIC") || "com.liminaloddities.elsewhere",
      "apns-push-type": "alert",
      "apns-priority": "10",
      "apns-expiration": String(Math.floor(Date.now() / 1000) + 3600),
      "content-type": "application/json",
    },
    body: JSON.stringify({ aps: { alert: { body }, sound: "default", "thread-id": "nods" } }),
  });
  if (res.ok) return "ok";
  const reason = await res.json().then((j) => j.reason).catch(() => "");
  return res.status === 410 || reason === "BadDeviceToken" || reason === "Unregistered" ? "gone" : "error";
}

Deno.serve(async (req) => {
  const secret = Deno.env.get("PUSH_HOOK_SECRET");
  if (!secret || req.headers.get("x-push-secret") !== secret) return new Response("no", { status: 401 });
  let payload: { type?: string; table?: string; record?: Nod };
  try { payload = await req.json(); } catch { return new Response("bad", { status: 400 }); }
  if (payload.type !== "INSERT" || !payload.record || !payload.table) return new Response("skip");
  const t = await target(payload.table, payload.record);
  if (!t) return new Response("skip");
  const { data: rows } = await db.from("device_tokens").select("token").eq("walker_id", t.to);
  let sent = 0;
  for (const { token } of rows || []) {
    const r = await send(token, t.body);
    if (r === "ok") sent++;
    if (r === "gone") await db.from("device_tokens").delete().eq("token", token);
  }
  return new Response(JSON.stringify({ sent }), { headers: { "content-type": "application/json" } });
});
