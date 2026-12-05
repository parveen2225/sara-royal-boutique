import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(f, "utf8");
const withEnv = async (env, fn) => {
  const keys = ["DESIGN_STUDIO_APPROVED_ONLY", "DEV_DB_LOCAL_ONLY", "DESIGN_STUDIO_APPROVED_IMAGE_PREFIXES"];
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  for (const k of keys) delete process.env[k];
  Object.assign(process.env, env);
  try { return await fn(); } finally { for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; } }
};

test("approved-only preview mode is OFF in production (neither variable set) and ON for the isolated local backend", async () => {
  const { approvedOnlyMode, isPubliclyShownImage } = await import("../src/data/designStudioHidden.ts");
  await withEnv({}, () => {
    assert.equal(approvedOnlyMode(), false);
    assert.equal(isPubliclyShownImage("/images/punjabi_1.jpg"), true, "nothing is hidden when the mode is off");
    assert.equal(isPubliclyShownImage(""), true);
  });
  await withEnv({ DEV_DB_LOCAL_ONLY: "1" }, () => assert.equal(approvedOnlyMode(), true));
  await withEnv({ DEV_DB_LOCAL_ONLY: "1", DESIGN_STUDIO_APPROVED_ONLY: "0" }, () => assert.equal(approvedOnlyMode(), false, "explicit 0 wins"));
  await withEnv({ DESIGN_STUDIO_APPROVED_ONLY: "1" }, () => assert.equal(approvedOnlyMode(), true));
});

test("in the preview only approved pictures are public: local static copies, plus configured prefixes; seed photos and empty values are not", async () => {
  const { isApprovedImage, isPubliclyShownImage } = await import("../src/data/designStudioHidden.ts");
  await withEnv({ DESIGN_STUDIO_APPROVED_ONLY: "1" }, () => {
    assert.equal(isPubliclyShownImage("/images/design-studio/neck-designs--round-neck.webp"), true);
    for (const seed of ["/images/punjabi_1.jpg", "/images/Designer_Suits1.jpg", "https://res.cloudinary.com/x/seed.jpg", "", undefined, null]) assert.equal(isPubliclyShownImage(seed), false, String(seed));
    assert.equal(isApprovedImage("https://res.cloudinary.com/x/design-studio-approved/a.webp"), false);
  });
  await withEnv({ DESIGN_STUDIO_APPROVED_ONLY: "1", DESIGN_STUDIO_APPROVED_IMAGE_PREFIXES: "https://res.cloudinary.com/x/design-studio-approved/, /other/" }, () => {
    assert.equal(isApprovedImage("https://res.cloudinary.com/x/design-studio-approved/a.webp"), true);
    assert.equal(isApprovedImage("/other/b.webp"), true);
    assert.equal(isApprovedImage("https://res.cloudinary.com/x/seed.jpg"), false);
  });
});

test("a design may borrow its style's picture only when it really is that style", async () => {
  const { designMatchesStyle } = await import("../src/data/designStudioHidden.ts");
  assert.equal(designMatchesStyle("Round Neck — Neck Designs", "Round Neck"), true);
  assert.equal(designMatchesStyle("A-Line Kurti — Kurti Designs", "A-Line Kurti"), true);
  assert.equal(designMatchesStyle("round neck - neck designs", "Round Neck"), true, "case and dash style do not matter");
  assert.equal(designMatchesStyle("Straight Pant — Pant Designs", "Palazzo"), false, "an unrelated approved style is never lent");
  assert.equal(designMatchesStyle("Round Neck — Neck Designs", "Neck"), false);
  assert.equal(designMatchesStyle("Round Neck — Neck Designs", ""), false);
  assert.equal(designMatchesStyle("Round Neck — Neck Designs", undefined), false);
});

test("public API routes apply the preview rules; Admin (?all=true) and the database rows are untouched", () => {
  const subs = read("src/app/api/design-studio/subcategories/route.ts");
  const cats = read("src/app/api/design-studio/categories/route.ts");
  const designs = read("src/app/api/design-studio/designs/route.ts");
  // styles / covers filtered only on the public branch
  assert.match(subs, /listAll\s*\?\s*found\s*:\s*found\.filter\(/); assert.match(subs, /isPubliclyShownImage\(s\.image\)/);
  assert.match(cats, /listAll \? found : found\.filter\(.*isPubliclyShownImage\(c\.image\)/);
  // the static catalogue (live-model photos) must never be a fallback in the preview
  assert.match(subs, /!approvedOnlyMode\(\)\) \{\s*return jsonOk\(getFallbackDesignSubcategories/);
  assert.match(cats, /formatted\.length === 0 && !approvedOnlyMode\(\)/);
  assert.match(designs, /formatted\.length === 0 && !approvedOnlyMode\(\)/);
  assert.match(designs, /if \(approvedOnlyMode\(\)\) return jsonOk\(\[\]\)/);
  // designs: swapped picture + hidden when unrelated, public branch only, applied BEFORE search/limit
  assert.match(designs, /if \(!listAll && approvedOnlyMode\(\)\) designs = designs\.flatMap\(\(d\) => approvedDesignView\(d\) \?\? \[\]\)/);
  assert.ok(designs.indexOf("approvedDesignView(d) ??") < designs.indexOf("const limit = params.get"));
  // no write route consults the preview mode
  for (const src of [subs, cats, designs]) { const post = src.slice(src.indexOf("export async function POST")); assert.doesNotMatch(post, /approvedOnlyMode|isPubliclyShownImage/); }
});

test("a pending style's page answers 404 only in the preview; the helper runs no query otherwise", () => {
  const page = read("src/app/design-studio/[category]/[subcategory]/page.tsx");
  assert.match(page, /isStylePubliclyVisible\(catSlug, subSlug\)\)\) notFound\(\)/);
  const helper = read("src/lib/designStudioVisibility.ts");
  assert.match(helper, /if \(!approvedOnlyMode\(\) \|\| !isMongoConfigured\(\)\) return true/);
});

test("categories with no approved style say 'Coming soon' instead of '0 styles'", () => {
  assert.match(read("src/components/boutique/DesignStudio/DesignStudioPage.tsx"), /"Coming soon"/);
});

test("Admin light theme: follows the single site theme (theme-light on <html>), keeps dark default, covers portalled modals + drawer, has a toggle", () => {
  const css = read("src/components/admin/ui/admin-ui.scss");
  assert.match(css, /\.theme-light \.admin_theme_dark,\s*\.theme-light \.commonModal\.modal\[class\*="admin_"\],\s*\.theme-light \.ad_drawer\s*\{\s*@include tokens-light;/);
  assert.match(css, /@mixin tokens \{[^}]*--ad-bg: #0b0d12;/s, "dark tokens unchanged");
  const whiteTints = css.split("\n").filter((l) => /rgba\(255, 255, 255, /.test(l) && !/--ad-w:/.test(l));
  assert.equal(whiteTints.length, 0, "white tints go through --ad-w: " + whiteTints.slice(0, 2).join(" | "));
  const nav = read("src/components/admin/AdminNavbar.tsx");
  assert.match(nav, /useTheme\(\)/); assert.match(nav, /className="ad_theme_btn"/); assert.match(nav, /aria-label=\{`Switch to/);
  assert.doesNotMatch(read("src/app/admin/layout.tsx"), /ThemeProvider/, "no second theme system in the admin layout");
});
