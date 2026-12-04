// Copies the site into dist/ and bundles the Supabase client into one local file,
// so the app never loads code from another origin.
import { build } from "esbuild";
import fs from "node:fs";
import { applyAppPatches } from "./app-patches.mjs";
import { ENTITY, SUPPORT_EMAIL, SITE_URL } from "./config.js";

const FILES = ["index.html", "app.js", "api.js", "data.js", "styles.css", "sw.js", "manifest.webmanifest", "apple-touch-icon.png", "icon-192.png", "icon-512.png", "brand.css", "celebrate.js", "postcard-share.js", "looks.js", "privacy.html", "terms.html", "cookies.html", "legal.css", "local.js", "config.js", "native.js"];
fs.mkdirSync("dist/vendor", { recursive: true });
for (const f of FILES) fs.copyFileSync(f, `dist/${f}`);

// Small text changes to files carried over unchanged from the last release.
const patch = (file, from, to) => { const s = fs.readFileSync(file, "utf8"); if (s.includes(from)) fs.writeFileSync(file, s.split(from).join(to)); };
patch("dist/data.js", "You and your Elsewhere ended a day", "You and your Trailmate ended a day");
patch("dist/data.js", "Only the most active pairs finish this one.", "The monarchs are flying south for the winter.");
// The Challenger Deep is drawn as a jagged trench with an ROV on its tether near the bottom.
patch("dist/data.js", 'b: [10, 90], kind: "w",', 'b: [8, 93], kind: "w",');
patch("dist/data.js", "M4 10H96L90 30L66 40L56 90H44L34 40L10 30Z", "M2 8H98L93 16L86 20L80 32L72 38L67 52L62 60L60 74L56 84L53 93H47L42 82L38 70L31 60L27 48L19 40L14 26L7 18Z M49.6 8V62H50.4V8Z M46 62V65H42V73H44V75H43V76.5H57V75H56V73H58V65H54V62Z");
if (!fs.readFileSync("dist/styles.css", "utf8").includes(".finish-link")) fs.appendFileSync("dist/styles.css", ".finish-link{align-self:center;color:var(--sub);text-decoration-color:var(--line);margin-top:4px}");

// Code changes to app.js since the carried-over copy (see app-patches.mjs).
fs.writeFileSync("dist/app.js", applyAppPatches(fs.readFileSync("dist/app.js", "utf8")));

// The top row sits under the header and scrolls away on a phone, and pins to the top on wider screens.
const TOP_TABS_CSS = `.tabs.tabs-top{position:static;margin:-6px -18px 0;padding:0 10px;background:none;-webkit-backdrop-filter:none;backdrop-filter:none;border-top:0;border-bottom:1px solid var(--line)}.tabs-top .tab{flex-direction:row;gap:6px;min-height:44px;font-size:13px}.tabs-top .tab svg{width:18px;height:18px}@media (min-width:520px){.tabs.tabs-top{margin-left:-24px;margin-right:-24px}}@media (min-width:700px){.tabs.tabs-top{position:sticky;top:0;padding-top:var(--safe-t);background:color-mix(in srgb,var(--bg) 88%,transparent);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}}`;
if (!fs.readFileSync("dist/styles.css", "utf8").includes(".tabs-top")) fs.appendFileSync("dist/styles.css", TOP_TABS_CSS);

await build({
  stdin: { contents: 'export { createClient } from "@supabase/supabase-js";', resolveDir: ".", loader: "js" },
  bundle: true, format: "esm", minify: true, target: "es2020", platform: "browser",
  outfile: "dist/vendor/supabase.js", legalComments: "none"
});
// The iPhone app's Capacitor runtime and push plugin. Only native.js loads it, and only inside the app.
await build({
  stdin: { contents: 'export { Capacitor, registerPlugin } from "@capacitor/core"; export { PushNotifications } from "@capacitor/push-notifications";', resolveDir: ".", loader: "js" },
  bundle: true, format: "esm", minify: true, target: "es2020", platform: "browser",
  outfile: "dist/vendor/capacitor.js", legalComments: "none"
});
// The legal pages take the company name and the support address from config.js once they're filled in.
const escHTML = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
for (const page of ["privacy.html", "terms.html", "cookies.html"]) {
  const file = `dist/${page}`;
  let html = fs.readFileSync(file, "utf8");
  if (ENTITY) html = html.split('<span class="todo">legal entity name</span>').join(escHTML(ENTITY));
  if (SUPPORT_EMAIL) {
    const link = `<a href="mailto:${escHTML(SUPPORT_EMAIL)}">${escHTML(SUPPORT_EMAIL)}</a>`;
    html = html.split('<span class="todo">contact email to be added</span>').join(link).split('<span class="todo">Contact email to be added</span>').join(link);
  }
  html = html.split("{{SITE_URL}}").join(SITE_URL);
  fs.writeFileSync(file, html);
}
console.log("built dist/");
