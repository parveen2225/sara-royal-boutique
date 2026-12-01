import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { ObjectId } from "mongodb";
import { toPublicDetail, toPublicListItem } from "../src/lib/publicSuits.ts";
import {
  PLACEHOLDER_WHATSAPP, assertLocalTarget, assertSource, buildCategoryDocs, buildSettings, buildSuitDoc, compareCatalogues, isAllowedSourcePath, makeReader,
} from "../scripts/catalog-sync-lib.mjs";

const hex = () => new ObjectId().toHexString();
const cdn = (n) => `https://res.cloudinary.com/demo/image/upload/v1/sara-royal/${n}.jpg`;

test("source guard: a plain https origin only; local reader only http://localhost:<port>", () => {
  assert.equal(assertSource("https://sararoyalboutique.com"), "https://sararoyalboutique.com");
  for (const bad of ["http://sararoyalboutique.com", "https://user:pw@sararoyalboutique.com", "https://sararoyalboutique.com/api", "https://sararoyalboutique.com/?x=1", "ftp://x", "nonsense"]) assert.throws(() => assertSource(bad), undefined, bad);
  assert.throws(() => makeReader("https://sararoyalboutique.com", { local: true }));
  assert.throws(() => makeReader("http://example.com", { local: true }));
  assert.doesNotThrow(() => makeReader("http://localhost:3001", { local: true }));
});

test("only the public read-only product endpoints may be requested; everything else is refused before any request", async () => {
  const id = hex();
  for (const ok of ["/api/suit-categories", "/api/suits", "/api/suits?limit=48&page=2", `/api/suits/${id}`]) assert.equal(isAllowedSourcePath(ok), true, ok);
  for (const bad of ["/api/admin/orders", "/api/customer/me", "/api/customer/orders", "/api/suit-cart/validate", "/api/settings/public", "/api/auth/login", `/api/suits/${id}/stock`, "/api/suits/SR-0001", "/api/suits/../admin", "/admin/orders", "https://evil.example/api/suits"]) assert.equal(isAllowedSourcePath(bad), false, bad);
  const calls = [];
  const get = makeReader("https://sararoyalboutique.com", { delayMs: 0, fetchImpl: async (url, init) => { calls.push([url, init]); return { ok: true, json: async () => ({ data: [] }) }; } });
  await assert.rejects(get("/api/admin/orders"), /not a public product endpoint/);
  await assert.rejects(get("/api/customer/me"), /not a public product endpoint/);
  assert.equal(calls.length, 0, "no request was made for a refused path");
  await get("/api/suit-categories");
  assert.deepEqual(calls.map(([u, i]) => [u, i.method, i.credentials, i.redirect, Boolean(i.body)]), [["https://sararoyalboutique.com/api/suit-categories", "GET", "omit", "error", false]]);
});

test("the sync scripts never send anything but GET (no POST / PUT / PATCH / DELETE, no request bodies, no cookies)", () => {
  for (const f of ["scripts/catalog-sync-lib.mjs", "scripts/dev-sync-catalog.mjs"]) {
    const code = fs.readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /method:\s*["'`](POST|PUT|PATCH|DELETE)/i, f);
    assert.doesNotMatch(code, /\bbody\s*:/, f);
    assert.doesNotMatch(code, /cookie|authorization|set-cookie/i, f);
    assert.doesNotMatch(code, /MONGODB_URI|process\.env\.MONGO/, `${f}: never reads the live database address`);
  }
});

test("destination guard: only a MongoDB on this machine, never the sample database", () => {
  assert.doesNotThrow(() => assertLocalTarget("mongodb://127.0.0.1:27018", "sara_preview"));
  assert.doesNotThrow(() => assertLocalTarget("mongodb://localhost:27018/", "sara_preview"));
  for (const bad of ["mongodb+srv://u:p@cluster0.abc.mongodb.net", "mongodb://10.0.0.5:27017", "mongodb://127.0.0.1.evil.com:27017", "mongodb://u:p@127.0.0.1:27017"]) assert.throws(() => assertLocalTarget(bad, "sara_preview"), /on this machine/, bad);
  assert.throws(() => assertLocalTarget("mongodb://127.0.0.1:27018", "sara_dev"), /sample-data database/);
  assert.throws(() => assertLocalTarget("mongodb://127.0.0.1:27018", "bad name!"), /Invalid database name/);
});

test("the real WhatsApp number is never copied", () => {
  assert.equal(buildSettings("Sara Royal Boutique").whatsappNumber, PLACEHOLDER_WHATSAPP);
  assert.equal(PLACEHOLDER_WHATSAPP, "919999999999");
});

// A suit with 3 designs (one sold out), a general photo, reference photos and 2 categories, as stored in MongoDB.
const cats = [{ _id: new ObjectId(), name: "Festive", slug: "festive", active: true }, { _id: new ObjectId(), name: "Winter", slug: "winter", active: true }];
const stored = (sku, { variants = true } = {}) => ({
  _id: new ObjectId(), sku, name: `Suit ${sku}`, description: "Soft pashmina.", details: "Dry clean only.", fabric: "Pashmina", color: variants ? "" : "Pink",
  originalPricePaise: 139900, salePricePaise: 104900, stock: variants ? 5 : 3, categoryIds: cats.map((c) => c._id),
  fabricImages: [{ url: cdn(`${sku}-main`), publicId: "p/1" }, { url: cdn(`${sku}-side`), publicId: "p/2" }], referenceImages: [{ url: cdn(`${sku}-ref`), publicId: "p/3" }], featured: true,
  variants: variants ? [
    { _id: new ObjectId(), code: `${sku}-V1`, images: [{ url: cdn(`${sku}-v1a`), publicId: "" }, { url: cdn(`${sku}-v1b`), publicId: "" }], stock: 2 },
    { _id: new ObjectId(), code: `${sku}-V2`, images: [{ url: cdn(`${sku}-v2`), publicId: "" }], stock: 0 },
    { _id: new ObjectId(), code: `${sku}-V4`, images: [{ url: cdn(`${sku}-v4`), publicId: "" }], stock: 3 },
  ] : [], createdAt: new Date("2026-11-20T10:00:00Z"),
});
const populated = (doc) => ({ ...doc, categoryIds: doc.categoryIds.map((id) => cats.find((c) => String(c._id) === String(id))) });

test("copy fidelity: the public payload turned into a local document serves back IDENTICAL list + detail data (designs, photos, stock, prices, discount)", () => {
  for (const original of [stored("SR-0007"), stored("SR-0008", { variants: false })]) {
    const detail = JSON.parse(JSON.stringify({ ...toPublicDetail(populated(original)) })); // what the live API returns (JSON)
    const copy = buildSuitDoc(detail);
    assert.equal(String(copy._id), detail.id, "the suit id is preserved, so links and carts keep working");
    assert.deepEqual(copy.variants.map((v) => String(v._id)), detail.variants.map((v) => v.id), "design ids preserved");
    assert.equal(copy.stock, original.stock, "stock = total of the designs' stock");
    assert.equal(copy.status, "published");
    assert.equal(copy.variantSeq, original.variants.length ? 4 : 0, "next design number continues after the highest used");
    assert.ok(copy.fabricImages.every((i) => i.publicId === ""), "the copy owns no live photo (nothing it could delete)");
    const again = JSON.parse(JSON.stringify(toPublicDetail(populated(copy))));
    assert.deepEqual(again, detail, `${original.sku}: local API output equals the live API output`);
    assert.deepEqual(JSON.parse(JSON.stringify(toPublicListItem(populated(copy)))), JSON.parse(JSON.stringify(toPublicListItem(populated(original)))));
  }
});

test("categories are rebuilt with the live ids; a suit's category missing from the category list is still created", () => {
  const detail = JSON.parse(JSON.stringify(toPublicDetail(populated(stored("SR-0009")))));
  const docs = buildCategoryDocs([{ id: String(cats[0]._id), name: "Festive", slug: "festive", description: "" }], [detail]);
  assert.deepEqual(docs.map((c) => [String(c._id), c.slug, c.active]).sort(), cats.map((c) => [String(c._id), c.slug, true]).sort());
});

test("compareCatalogues: identical passes; a changed price / stock / design photo / order / missing suit is reported", () => {
  const base = JSON.parse(JSON.stringify(toPublicDetail(populated(stored("SR-0001"))))); // built once: same ids every time
  const mk = (over = {}) => ({ ...structuredClone(base), ...over });
  const cat = (details) => ({ listed: details, details });
  const a = cat([mk()]);
  assert.deepEqual(compareCatalogues(a, cat([mk()])), []);
  assert.match(compareCatalogues(a, cat([mk({ salePricePaise: 1 })])).join(), /SR-0001\.salePricePaise/);
  assert.match(compareCatalogues(a, cat([mk({ maxQuantity: 0, inStock: false })])).join(), /maxQuantity/);
  assert.match(compareCatalogues(a, cat([mk({ variants: [] })])).join(), /variants differs/);
  assert.match(compareCatalogues(a, cat([])).join(), /missing in the second/);
  const two = cat([mk(), { ...mk(), sku: "SR-0002", id: hex() }]), swapped = cat([{ ...mk(), sku: "SR-0002", id: two.details[1].id }, mk()]);
  assert.match(compareCatalogues(two, swapped).join(), /order differs/);
});

test("dev backend: preview databases never get the invented sample data; sample DB stays the default", () => {
  const s = fs.readFileSync("scripts/dev-backend.mjs", "utf8");
  assert.match(s, /const DB_NAME = argAfter\("--db"\) \|\| SAMPLE_DB;/);
  assert.match(s, /if \(!previewMode\) \{\s*if \(\(await db\.collection\("unstitchedsuits"\)\.countDocuments\(\)\) === 0\) \{\s*const r = await seedDevDatabase\(db\);/);
  assert.match(s, /DEV_DB_LOCAL_ONLY: "1"/);
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(pkg.scripts["dev:local"], "node scripts/dev-backend.mjs");
  assert.equal(pkg.scripts["dev:preview"], "node scripts/dev-backend.mjs --db sara_preview");
  assert.equal(pkg.scripts["dev:sync-catalog"], "node scripts/dev-sync-catalog.mjs");
});
