// Elsewhere: creates a private device account for a new adult walker.
// The account has no email anyone can reach and a random password that only this phone ever holds.
// Deployed with verify_jwt off: the caller has no account yet, and the function rate-limits by a salted IP hash.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGINS = new Set([
  "https://elsewhere-seven-zeta.vercel.app",
  "https://the-long-walk-mocha.vercel.app",
  "http://localhost:8765",
  "http://127.0.0.1:8765",
  "capacitor://localhost", // the iPhone app (Capacitor serves the app from this origin)
]);
// The real domain, once bought: set the SITE_ORIGIN secret (for example https://yourdomain.com, comma-separate
// a second like https://www.yourdomain.com) and redeploy. No code change needed.
for (const o of (Deno.env.get("SITE_ORIGIN") || "").split(",")) if (o.trim()) ORIGINS.add(o.trim().replace(/\/+$/, ""));
// Vercel preview deployments of the "elsewhere" project.
const PREVIEW = /^https:\/\/elsewhere-[a-z0-9-]+-charlie-hilbrants-projects\.vercel\.app$/;
const allowed = (origin: string | null) => !!origin && (ORIGINS.has(origin) || PREVIEW.test(origin));
const LIMIT_IP_HOUR = 5;
const LIMIT_IP_DAY = 20;
const LIMIT_ALL_HOUR = 600;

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

async function countSince(column: string | null, value: string | null, sinceMs: number): Promise<number> {
  let q = admin.from("join_attempts").select("id", { count: "exact", head: true }).gte("created_at", new Date(Date.now() - sinceMs).toISOString());
  if (column && value) q = q.eq(column, value);
  const { count, error } = await q;
  if (error) throw error;
  return count ?? 0;
}

Deno.serve(async (req: Request) => {
  const headers = headersFor(req.headers.get("origin"));
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "method" });

  let body: { adult?: unknown } = {};
  try { body = await req.json(); } catch { return reply(400, { error: "body" }); }
  if (body.adult !== true) return reply(403, { error: "adults only" });

  try {
    // The IP is only ever kept as a salted fingerprint, and only for two days.
    const ipHash = await sha256Hex(`elsewhere-join:${SERVICE_KEY.slice(-24)}:${clientIp(req)}`);
    const [hour, day, all] = await Promise.all([
      countSince("ip_hash", ipHash, 3600e3),
      countSince("ip_hash", ipHash, 86400e3),
      countSince(null, null, 3600e3),
    ]);
    if (hour >= LIMIT_IP_HOUR || day >= LIMIT_IP_DAY || all >= LIMIT_ALL_HOUR) return reply(429, { error: "busy" });
    await admin.from("join_attempts").insert({ ip_hash: ipHash });
    if (Math.random() < 0.05) await admin.from("join_attempts").delete().lt("created_at", new Date(Date.now() - 2 * 86400e3).toISOString());

    const email = `${crypto.randomUUID()}@walkers.elsewhere.invalid`;
    const password = randomSecret();
    const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata: { kind: "device" } });
    if (error) { console.error("createUser", error.message); return reply(500, { error: "account" }); }
    return reply(200, { email, password });
  } catch (err) {
    console.error("join", err instanceof Error ? err.message : String(err));
    return reply(500, { error: "server" });
  }
});
