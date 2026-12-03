import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(f, "utf8");

test("the standalone Gallery page is gone from navigation, footer, 404 page and sitemap", () => {
  assert.doesNotMatch(read("src/components/common/header/Header.tsx"), /["']\/gallery["']/);
  assert.doesNotMatch(read("src/components/common/footer/Footer.tsx"), /["']\/gallery["']/);
  assert.doesNotMatch(read("src/app/not-found.tsx"), /\/gallery/);
  assert.doesNotMatch(read("src/app/sitemap.ts"), /\/gallery/);
  assert.doesNotMatch(read("src/lib/headerTone.ts"), /"\/gallery"/);
  assert.equal(fs.existsSync("src/app/gallery/page.tsx"), false, "no public /gallery route file");
  assert.equal(fs.existsSync("src/components/boutique/GalleryPage"), false);
});

test("/gallery redirects permanently to /design-studio", async () => {
  const cfg = (await import("../next.config.ts")).default;
  const rules = await cfg.redirects();
  assert.deepEqual(rules.filter((r) => r.source === "/gallery"), [{ source: "/gallery", destination: "/design-studio", permanent: true }]);
});

test("nothing in the site links to /gallery any more (no broken links)", () => {
  const files = [];
  const walk = (d) => { for (const n of fs.readdirSync(d)) { const p = `${d}/${n}`; if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(n)) files.push(p); } };
  walk("src");
  const offenders = files.filter((f) => /(href|to)=[{"'`]+\/gallery["'`]|href:\s*["']\/gallery["']|["']\/gallery["']/.test(read(f)) && !/api\/urls\.ts$/.test(f));
  assert.deepEqual(offenders, []);
});

test("Gallery data, its API, model and the Admin Gallery screen are kept for future use", () => {
  for (const f of ["src/app/admin/gallery/page.tsx", "src/app/api/gallery/route.ts", "src/models/GalleryItem.ts", "src/data/gallery.ts"]) assert.ok(fs.existsSync(f), f);
  assert.match(read("src/lib/admin/nav.ts"), /gallery/i, "Admin navigation still lists Gallery");
  assert.match(read("src/lib/api/urls.ts"), /\/gallery/);
});

test("product galleries, thumbnails and the stitching reference images are untouched", () => {
  for (const f of ["src/components/shop/SuitImageLightbox.tsx", "src/components/shop/SuitCard.tsx", "src/pages/SuitDetailPage/SuitDetailPage.tsx"]) assert.ok(fs.existsSync(f), f);
  assert.match(read("src/pages/SuitDetailPage/SuitDetailPage.tsx"), /SuitImageLightbox/);
});

test("Design Studio hero no longer calls itself a gallery", () => {
  assert.doesNotMatch(read("src/components/boutique/DesignStudio/DesignStudioPage.tsx"), /Inspiration Gallery/);
});
