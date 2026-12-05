// Elsewhere sandbox: makes a test walker for the admin to try the app with.
// A test walker is an ordinary device account whose walkers row carries is_test, which only this function sets.
// Test walkers pair only with each other and never count toward everyone's totals (see the sandbox migration).
// Deployed with verify_jwt on: the caller must be signed in, and must be an admin or a test walker already.
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGINS = new Set([
  "https://elsewhere-seven-zeta.vercel.app",
  "http://localhost:8765",
  "http://127.0.0.1:8765",
]);
for (const o of (Deno.env.get("SITE_ORIGIN") || "").split(",")) if (o.trim()) ORIGINS.add(o.trim().replace(/\/+$/, ""));
const PREVIEW = /^https:\/\/elsewhere-[a-z0-9-]+-charlie-hilbrants-projects\.vercel\.app$/;
const allowed = (origin: string | null) => !!origin && (ORIGINS.has(origin) || PREVIEW.test(origin));
// Enough to play out a few legs at once, few enough that a slip can't flood anything.
const MAX_TEST_WALKERS = 12;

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

function randomSecret(bytes = 32): string {
  const raw = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...raw)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

Deno.serve(async (req: Request) => {
  const headers = headersFor(req.headers.get("origin"));
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "method" });

  try {
    const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
    const { data: who, error: whoErr } = await admin.auth.getUser(token);
    if (whoErr || !who?.user) return reply(401, { error: "signed out" });
    const { data: caller } = await admin.from("walkers").select("is_admin, is_test").eq("id", who.user.id).maybeSingle();
    if (!caller || !(caller.is_admin || caller.is_test)) return reply(403, { error: "sandbox only" });

    const { count, error: countErr } = await admin.from("walkers").select("id", { count: "exact", head: true }).eq("is_test", true).eq("is_admin", false);
    if (countErr) throw countErr;
    if ((count ?? 0) >= MAX_TEST_WALKERS) return reply(429, { error: "full" });

    const { data: names, error: namesErr } = await admin.rpc("trail_name_choices");
    if (namesErr || !names?.length) throw namesErr || new Error("no names");
    const name = names[Math.floor(Math.random() * names.length)];

    const email = `${crypto.randomUUID()}@sandbox.elsewhere.invalid`;
    const password = randomSecret();
    const { data: made, error: makeErr } = await admin.auth.admin.createUser({
      email, password, email_confirm: true, app_metadata: { kind: "device", sandbox: true },
    });
    if (makeErr || !made?.user) { console.error("createUser", makeErr?.message); return reply(500, { error: "account" }); }
    const now = new Date().toISOString();
    const { error: rowErr } = await admin.from("walkers").insert({
      id: made.user.id, walker_name: name, family: 0, name_chosen: true, is_test: true,
      agreed_terms: "2026-12-04", agreed_at: now, adult_confirmed_at: now,
    });
    if (rowErr) {
      console.error("walker row", rowErr.message);
      await admin.auth.admin.deleteUser(made.user.id).catch(() => {});
      return reply(500, { error: "walker" });
    }
    return reply(200, { email, password, name, id: made.user.id });
  } catch (err) {
    console.error("sandbox-walker", err instanceof Error ? err.message : String(err));
    return reply(500, { error: "server" });
  }
});
