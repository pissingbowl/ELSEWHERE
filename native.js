// The iPhone app's native parts, reached through Capacitor. On the web (and in any browser) none of this
// runs: isNative() is false, every function returns null or does nothing, and the Capacitor code is never loaded.
//
// Four native plugins sit behind this file. Three are written for Elsewhere (ios/App/App/Plugins) and one is
// Capacitor's own push plugin:
//   ElsewhereHealth  today's steps and walking distance from Apple Health
//   Keeper           the Keeper subscription and lifetime purchase through StoreKit 2, with Restore Purchases
//   WalkActivity     the Walk now Live Activity on the Lock Screen and in the Dynamic Island
//   PushNotifications  nods arriving while the app is closed

// The App Store product IDs. They must match App Store Connect and ios/App/App/Elsewhere.storekit.
export const KEEPER_PRODUCTS = {
  monthly: "com.liminaloddities.elsewhere.keeper.monthly",
  yearly: "com.liminaloddities.elsewhere.keeper.yearly",
  lifetime: "com.liminaloddities.elsewhere.keeper.lifetime",
};

export const isNative = () => {
  try { return !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform()); } catch (err) { return false; }
};

let plugins = null;
async function P() {
  if (!isNative()) return null;
  if (!plugins) {
    plugins = import("./vendor/capacitor.js").then(({ registerPlugin, PushNotifications }) => ({
      Health: registerPlugin("ElsewhereHealth"),
      Keeper: registerPlugin("Keeper"),
      Walk: registerPlugin("WalkActivity"),
      Push: PushNotifications,
    })).catch(() => null);
  }
  return plugins;
}

// Apple Health ------------------------------------------------------------------------------------------
// Today's total, read straight from HealthKit: { mi, steps }. Null on the web, or when Health access was
// refused (HealthKit doesn't say which: a refused read just looks like zero, so zero is treated as "nothing").
export async function healthToday() {
  const p = await P(); if (!p) return null;
  try {
    await p.Health.requestAuthorization();
    const r = await p.Health.today();
    const mi = Number(r && r.miles), steps = Math.round(Number(r && r.steps) || 0);
    if (!(mi > 0) && !(steps > 0)) return null;
    return { mi: mi > 0 ? mi : null, steps };
  } catch (err) { return null; }
}

// Keeper (StoreKit 2) -------------------------------------------------------------------------------------
// The three products with Apple's localized prices: { monthly: "$2.99", ... }. Null when StoreKit has none yet
// (before the products exist in App Store Connect, or without the .storekit file in Xcode).
export async function keeperPrices() {
  const p = await P(); if (!p) return null;
  try {
    const { products } = await p.Keeper.products({ ids: Object.values(KEEPER_PRODUCTS) });
    if (!products || !products.length) return null;
    const out = {};
    for (const [k, id] of Object.entries(KEEPER_PRODUCTS)) { const pr = products.find((x) => x.id === id); if (pr) out[k] = pr.displayPrice; }
    return out;
  } catch (err) { return null; }
}
// Whether this Apple ID holds Keeper right now: true, false, or null on the web.
export async function keeperActive() {
  const p = await P(); if (!p) return null;
  try { const r = await p.Keeper.status(); return !!(r && r.active); } catch (err) { return null; }
}
// Buys one plan ("monthly", "yearly" or "lifetime"). Resolves to "bought", "pending" (Ask to Buy, or the bank
// needs a step), "cancelled", or "failed". Apple's own sheet asks the walker to confirm; nothing is charged here.
export async function keeperBuy(plan) {
  const p = await P(); if (!p) return "failed";
  try { const r = await p.Keeper.purchase({ id: KEEPER_PRODUCTS[plan] }); return (r && r.result) || "failed"; } catch (err) { return "failed"; }
}
// Restore Purchases: asks the App Store to sync, then reports whether Keeper is active.
export async function keeperRestore() {
  const p = await P(); if (!p) return null;
  try { const r = await p.Keeper.restore(); return !!(r && r.active); } catch (err) { return null; }
}
// Opens Apple's subscription management sheet, where the walker can change plans or cancel.
export async function keeperManage() {
  const p = await P(); if (!p) return false;
  try { await p.Keeper.manage(); return true; } catch (err) { return false; }
}

// Walk now Live Activity -------------------------------------------------------------------------------
let walkOn = false, lastPush = 0;
export async function walkActivityStart(you, them) {
  const p = await P(); if (!p) return;
  try { await p.Walk.start({ you: you || "You", them: them || "" }); walkOn = true; lastPush = 0; } catch (err) { walkOn = false; }
}
// Called as often as the walk screen likes; sends at most one update every 15 seconds, or at once when forced
// (a nod), because iOS limits how often a Live Activity can change.
export async function walkActivityUpdate(s, force = false) {
  if (!walkOn) return;
  const t = Date.now();
  if (!force && t - lastPush < 15000) return;
  lastPush = t;
  const p = await P(); if (!p) return;
  try {
    await p.Walk.update({ them: s.them || "", mySteps: Math.round(s.mySteps || 0), theirSteps: Math.round(s.theirSteps || 0), nodsIn: s.nodsIn || 0, nodsOut: s.nodsOut || 0 });
  } catch (err) { /* the activity was dismissed */ }
}
export async function walkActivityEnd(s) {
  if (!walkOn) return;
  walkOn = false;
  const p = await P(); if (!p) return;
  try { await p.Walk.end({ mySteps: Math.round((s && s.mySteps) || 0), theirSteps: Math.round((s && s.theirSteps) || 0) }); } catch (err) { /* already gone */ }
}

// Push notifications for nods ----------------------------------------------------------------------------
// Asks once for permission (iOS shows its own prompt), then hands the device token to saveToken.
// Tapping a nod notification just opens the app, which shows the nod as usual.
let pushAsked = false;
export async function pushRegister(saveToken) {
  if (pushAsked) return; pushAsked = true;
  const p = await P(); if (!p) return;
  try {
    p.Push.addListener("registration", (t) => { if (t && t.value) Promise.resolve(saveToken(t.value)).catch(() => {}); });
    p.Push.addListener("registrationError", () => {});
    let perm = await p.Push.checkPermissions();
    if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await p.Push.requestPermissions();
    if (perm.receive === "granted") await p.Push.register();
  } catch (err) { /* no push on this device */ }
}
