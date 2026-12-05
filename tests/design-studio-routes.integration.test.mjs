// Calls the real public route handlers and the sitemap against the LOCAL MongoDB (127.0.0.1:27018/sara_preview, the isolated dev copy).
// Skipped automatically when that database is not running or is not the expected Design Studio copy. It only ever reads, and it refuses
// anything but a loopback database, so it can never touch production.
import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";

const URI = "mongodb://127.0.0.1:27018/sara_preview";
const up = await new Promise((res) => { const s = net.connect(27018, "127.0.0.1"); s.once("connect", () => { s.destroy(); res(true); }); s.once("error", () => res(false)); setTimeout(() => { s.destroy(); res(false); }, 1500); });

const KEYS = ["DESIGN_STUDIO_APPROVED_ONLY", "DEV_DB_LOCAL_ONLY", "MONGODB_URI"];
const saved = Object.fromEntries(KEYS.map((k) => [k, process.env[k]]));
const setMode = (m) => { process.env.MONGODB_URI = URI; delete process.env.DEV_DB_LOCAL_ONLY; if (m === undefined) delete process.env.DESIGN_STUDIO_APPROVED_ONLY; else process.env.DESIGN_STUDIO_APPROVED_ONLY = m; };

let mods = null; let ready = false;
if (up) {
  setMode(undefined);
  const { NextRequest } = await import("next/server");
  const cats = await import("../src/app/api/design-studio/categories/route.ts");
  const subs = await import("../src/app/api/design-studio/subcategories/route.ts");
  const des = await import("../src/app/api/design-studio/designs/route.ts");
  const sitemap = (await import("../src/app/sitemap.ts")).default;
  const get = async (m, p) => (await (await m.GET(new NextRequest(`http://localhost/api/design-studio/${p}`))).json()).data;
  mods = { cats, subs, des, sitemap, get };
  try { const n = (await get(cats, "categories")).length; ready = n === 12; } catch { ready = false; }
}
const opts = { skip: !up ? "local MongoDB (27018) is not running" : !ready ? "local DB is not the Design Studio copy" : false };
const snapshot = async () => ({ c: await mods.get(mods.cats, "categories"), s: await mods.get(mods.subs, "subcategories"), d: await mods.get(mods.des, "designs") });
const dsUrls = async () => (await mods.sitemap()).map((u) => u.url).filter((u) => /\/design-studio(\/|$)/.test(u));
const isLocal = (u) => String(u || "").startsWith("/images/design-studio/");

test("flag unset or 0 (the production configuration): behaviour is exactly as before, nothing hidden except Handwork", opts, async () => {
  for (const m of [undefined, "0"]) {
    setMode(m); const { c, s, d } = await snapshot();
    assert.equal(c.length, 12); assert.equal(s.length, 137); assert.equal(d.length, 24);
    assert.equal(c.filter((x) => /handwork/.test(x.slug)).length, 0); assert.equal(s.filter((x) => /handwork|zardosi/.test(x.slug)).length, 0);
    const urls = await dsUrls(); assert.equal(urls.length, 1 + 12 + 137, "sitemap lists every public category and style");
  }
});

test("flag 1 (approved-only preview): only approved styles, covers and design cards are public; sitemap matches the API exactly", opts, async () => {
  setMode("1"); const { c, s, d } = await snapshot();
  assert.ok(c.length > 0 && c.every((x) => isLocal(x.image)), "every public category cover is approved");
  assert.ok(s.length > 0 && s.length < 137 && s.every((x) => isLocal(x.image)), "only approved styles");
  assert.ok(d.every((x) => isLocal(x.thumbnailImage) && x.galleryImages.every(isLocal)), "design cards carry approved pictures only");
  assert.ok(d.every((x) => x.title.split(/\s[—–-]\s/)[0].trim().toLowerCase() === x.subcategoryName.toLowerCase()), "a design only borrows its own style's picture");
  assert.equal(c.filter((x) => /handwork/.test(x.slug)).length + s.filter((x) => /handwork|zardosi/.test(x.slug)).length, 0);
  assert.equal(c.reduce((n, x) => n + x.subcategoryCount, 0), s.length, "category counts add up to the visible styles");
  const urls = new Set(await dsUrls());
  const expected = new Set([ "https://sararoyalboutique.com/design-studio", ...c.map((x) => `https://sararoyalboutique.com/design-studio/${x.slug}`), ...s.map((x) => `https://sararoyalboutique.com/design-studio/${x.categorySlug}/${x.slug}`) ]);
  assert.deepEqual([...urls].sort(), [...expected].sort(), "the sitemap lists exactly the public URLs");
  assert.ok(![...urls].some((u) => /handwork|zardosi/i.test(u)), "Handwork is not in the sitemap");
  // a pending style (no approved picture) is neither in the API nor in the sitemap
  assert.ok(![...urls].some((u) => u.endsWith("/sleeves-designs/umbrella-sleeves")));
  // approving one more style would make it public: the rule is data-driven, not a hard-coded list
  const { isPubliclyShownImage } = await import("../src/data/designStudioHidden.ts");
  assert.equal(isPubliclyShownImage("/images/design-studio/sleeves-designs--umbrella-sleeves.webp"), true);
});

test.after(() => { for (const k of KEYS) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } setTimeout(() => process.exit(process.exitCode ?? 0), 50); });
