// Elsewhere: sends the one email a walker asked for when a Trailmate arrives.
// The app calls this right after it asks for a pair; it sends whatever is queued in private.mail_out, for anyone.
// Deployed with verify_jwt on, so only a signed-in walker can wake it. It sends nothing until the mail secrets are set:
//   RESEND_API_KEY  an API key from Resend (resend.com), whose domain is verified there
//   MAIL_FROM       the sender, for example "Elsewhere <hello@yourdomain.com>"
//   SITE_URL        where the email points, for example https://elsewhere-seven-zeta.vercel.app
import { createClient } from "npm:@supabase/supabase-js@2";

const ORIGINS = new Set([
  "https://elsewhere-seven-zeta.vercel.app",
  "http://localhost:8765",
  "http://127.0.0.1:8765",
]);
for (const o of (Deno.env.get("SITE_ORIGIN") || "").split(",")) if (o.trim()) ORIGINS.add(o.trim().replace(/\/+$/, ""));
const PREVIEW = /^https:\/\/elsewhere-[a-z0-9-]+-charlie-hilbrants-projects\.vercel\.app$/;
const allowed = (origin: string | null) => !!origin && (ORIGINS.has(origin) || PREVIEW.test(origin));

const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const KEY = Deno.env.get("RESEND_API_KEY") || "";
const FROM = Deno.env.get("MAIL_FROM") || "";
const SITE = (Deno.env.get("SITE_URL") || "https://elsewhere-seven-zeta.vercel.app").replace(/\/+$/, "");

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function message(name: string) {
  const text = `Your Trailmate is here. They walk as ${name}.\n\nOpen Elsewhere to see the cabinet you'll fill: ${SITE}\n\n` +
    `You asked for one email when a Trailmate arrives. Switch it off any time in Elsewhere's Settings.`;
  const html = `<p>Your Trailmate is here. They walk as <b>${esc(name)}</b>.</p>` +
    `<p><a href="${esc(SITE)}">Open Elsewhere</a> to see the cabinet you'll fill.</p>` +
    `<p style="color:#777;font-size:13px">You asked for one email when a Trailmate arrives. Switch it off any time in Elsewhere's Settings.</p>`;
  return { subject: "Your Trailmate is here", text, html };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const headers: Record<string, string> = { "Content-Type": "application/json", "Cache-Control": "no-store", "Vary": "Origin" };
  if (allowed(origin)) {
    headers["Access-Control-Allow-Origin"] = origin!;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "apikey, authorization, content-type, x-client-info";
  }
  const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, { error: "method" });
  if (!KEY || !FROM) return reply(200, { sent: 0, off: true });

  const { data: due, error } = await admin.rpc("mail_due_rows", { max_rows: 20 });
  if (error) return reply(500, { error: "queue" });
  let sent = 0;
  for (const row of (due || []) as { id: number; email: string; trail_name: string }[]) {
    const m = message(row.trail_name);
    let ok = false;
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", "Idempotency-Key": `trailmate-${row.id}` },
        body: JSON.stringify({ from: FROM, to: [row.email], subject: m.subject, text: m.text, html: m.html }),
      });
      ok = res.ok;
    } catch { ok = false; }
    await admin.rpc("mail_mark", { mail_id: row.id, ok });
    if (ok) sent++;
  }
  return reply(200, { sent });
});
