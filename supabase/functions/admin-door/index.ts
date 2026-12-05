// Elsewhere admin door: the admin code opens one dedicated admin account, from the welcome screen, on any device.
// The account is a test walker with admin on (see the admin_door migration): it pairs only with test walkers and
// never counts toward everyone's totals. Each opening gives the account a fresh password that only that device holds.
// Deployed with verify_jwt off: the caller has no account yet. Wrong codes are capped per salted IP fingerprint and
// globally, inside public.admin_door.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGINS = new Set([
  "https://elsewhere-seven-zeta.vercel.app",
  "http://localhost:8765",
  "http://127.0.0.1:8765",
]);
for (const o of (Deno.env.get("SITE_ORIGIN") || "").split(",")) if (o.trim()) ORIGINS.add(o.trim().replace(/\/+$/, ""));
const PREVIEW = /^https:\/\/elsewhere-[a-z0-9-]+-charlie-hilbrants-projects\.vercel\.app$/;
const allowed = (origin: string | null) => !!origin && (ORIGINS.has(origin) || PREVIEW.test(origin));

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

function headersFor(origin: string | null): Record<string, string> {
  const h: Record<string, string> = { "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin" };
  if (allowed(origin)) {
    h["Access-Control-Allow-Origin"] = origin!;
    h["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "apikey, authorization, content-type, x-client-info";
    h["Access-Control-Max-Age"] = "86400";
  }
  return h;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomSecret(bytes = 32): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for") || "";
  return (req.headers.get("cf-connecting-ip") || req.headers.get("x-real-ip") || fwd.split(",")[0] || "unknown").trim();
}

Deno.serve(async (req: Request) => {
  const headers = headersFor(req.headers.get("origin"));
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "method" });

  let body: { code?: unknown } = {};
  try { body = await req.json(); } catch { return reply(400, { error: "body" }); }
  const code = typeof body.code === "string" ? body.code.trim().slice(0, 200) : "";
  if (!code) return reply(400, { error: "code" });

  try {
    const ipHash = await sha256Hex(`elsewhere-admin-door:${SERVICE_KEY.slice(-24)}:${clientIp(req)}`);
    const { data: door, error: doorErr } = await admin.rpc("admin_door", { code, ip_hash: ipHash });
    if (doorErr) throw doorErr;
    if (door?.limited) return reply(429, { error: "busy" });
    if (!door?.ok) return reply(403, { error: "code" });

    const password = randomSecret();
    let id: string | null = door.id ?? null;
    let email: string;
    let name: string;
    if (id) {
      const { data: u, error: uErr } = await admin.auth.admin.updateUserById(id, { password });
      if (uErr || !u?.user?.email) throw uErr || new Error("no email");
      email = u.user.email;
      const { data: w } = await admin.from("walkers").select("walker_name").eq("id", id).maybeSingle();
      name = w?.walker_name ?? "";
    } else {
      const { data: names, error: namesErr } = await admin.rpc("trail_name_choices");
      if (namesErr || !names?.length) throw namesErr || new Error("no names");
      name = names[Math.floor(Math.random() * names.length)];
      email = `admin-${crypto.randomUUID()}@sandbox.elsewhere.invalid`;
      const { data: made, error: makeErr } = await admin.auth.admin.createUser({
        email, password, email_confirm: true, app_metadata: { kind: "device", sandbox: true, admin_door: true },
      });
      if (makeErr || !made?.user) throw makeErr || new Error("no user");
      id = made.user.id;
      const now = new Date().toISOString();
      const { error: rowErr } = await admin.from("walkers").insert({
        id, walker_name: name, family: 0, name_chosen: true, is_test: true, is_admin: true,
        agreed_terms: "2026-12-04", agreed_at: now, adult_confirmed_at: now,
      });
      const { error: keepErr } = rowErr ? { error: rowErr } : await admin.rpc("admin_door_keep", { walker: id });
      if (keepErr) {
        await admin.auth.admin.deleteUser(id).catch(() => {});
        throw keepErr;
      }
    }
    return reply(200, { email, password, name });
  } catch (err) {
    console.error("admin-door", err instanceof Error ? err.message : String(err));
    return reply(500, { error: "server" });
  }
});
