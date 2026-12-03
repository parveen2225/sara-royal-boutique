// The server page readers (lib/publicCatalog.ts) must return EXACTLY what the public API returns, so a page and the app agree.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startTestEnv, makeReq, json } from "./helpers/testEnv.mjs";

let env, Suit, nextSku, Cat, Banner, C, R = {};
const u = (n) => `https://res.cloudinary.com/demo/image/upload/v1/sara-royal/c-${n}.jpg`;
const ctx = (id) => ({ params: Promise.resolve({ id }) });
let ipN = 0; const ip = () => `10.6.${Math.floor(++ipN / 250)}.${ipN % 250}`;

before(async () => {
  env = await startTestEnv();
  ({ default: Suit, nextSku } = await import("../src/models/UnstitchedSuit.ts"));
  ({ default: Cat } = await import("../src/models/SuitCategory.ts"));
  ({ default: Banner } = await import("../src/models/HeroBanner.js"));
  C = await import("../src/lib/publicCatalog.ts");
  R.list = await import("../src/app/api/suits/route.ts");
  R.one = await import("../src/app/api/suits/[id]/route.ts");
  R.hero = await import("../src/app/api/hero-banner/route.ts");
});
after(() => env?.stop());
beforeEach(() => env.reset());

const mk = async (over = {}) => Suit.create({ sku: await nextSku(), name: "S", originalPricePaise: 200000, salePricePaise: 150000, stock: 5, fabricImages: [{ url: u(1), publicId: "p/1" }], status: "published", ...over });
const apiList = async (qs) => (await json(await R.list.GET(await makeReq(`/api/suits${qs}`, { ip: ip() })))).body.data.items;
const apiOne = async (id) => json(await R.one.GET(await makeReq(`/api/suits/${id}`, { ip: ip() }), ctx(id)));
const clean = (x) => JSON.parse(JSON.stringify(x));

test("list: same suits, same order, same fields as GET /api/suits (newest and featured)", async () => {
  const cat = await Cat.create({ name: "Winter", slug: "winter", active: true });
  await mk({ name: "A", featured: true, categoryIds: [cat._id], createdAt: new Date("2026-01-01") });
  await mk({ name: "B", createdAt: new Date("2026-02-01"), stock: 0 });
  await mk({ name: "C", featured: true, createdAt: new Date("2026-03-01"), stock: 2, variants: [{ code: "x-V1", images: [{ url: u(2), publicId: "" }], stock: 2 }] });
  await mk({ name: "Hidden", status: "draft" });
  assert.deepEqual(clean(await C.loadSuitList({ limit: 4 })), clean(await apiList("?limit=4")));
  assert.deepEqual(clean(await C.loadSuitList({ limit: 12, featured: true })), clean(await apiList("?limit=12&featured=true")));
  assert.equal((await C.loadSuitList({ limit: 12 })).some((s) => s.name === "Hidden"), false);
});

test("Collections default view: the server's seed equals GET /api/suits (page 1, 12, newest) and GET /api/suit-categories", async () => {
  const cat = await Cat.create({ name: "Winter", slug: "winter", active: true, displayOrder: 1 });
  await Cat.create({ name: "Hidden cat", slug: "hidden-cat", active: false });
  for (let i = 0; i < 14; i++) await mk({ name: `S${i}`, categoryIds: i % 2 ? [cat._id] : [], createdAt: new Date(2026, 0, i + 1), stock: i % 3 ? 4 : 0 });
  await mk({ name: "Hidden", status: "draft" });
  await mk({ name: "V", stock: 2, variants: [{ code: "x-V1", images: [{ url: u(2), publicId: "" }], stock: 2 }] });
  const seed = await C.readCollectionsSeed();
  const apiPage = (await json(await R.list.GET(await makeReq("/api/suits?limit=12", { ip: ip() })))).body.data;
  assert.deepEqual(clean(seed.list), clean(apiPage));
  assert.equal(seed.list.items.length, 12);
  assert.equal(seed.list.pages, 2);
  assert.equal(seed.list.items.some((x) => x.name === "Hidden"), false);
  const Cats = await import("../src/app/api/suit-categories/route.ts");
  const apiCats = (await json(await Cats.GET())).body.data;
  assert.deepEqual(clean(seed.categories), clean(apiCats));
  assert.deepEqual(seed.categories.map((c) => c.slug), ["winter"], "inactive categories are not offered");
});

test("detail: same data and related suits as GET /api/suits/:id; unknown, draft and malformed keys are 'notfound'", async () => {
  const cat = await Cat.create({ name: "Winter", slug: "winter", active: true });
  const a = await mk({ name: "A", categoryIds: [cat._id], description: "d" });
  await mk({ name: "B", categoryIds: [cat._id] });
  const draft = await mk({ name: "D", status: "draft" });
  const viaApi = (await apiOne(String(a._id))).body.data;
  const got = await C.loadSuitDetail(String(a._id));
  assert.equal(got.status, "ok");
  assert.deepEqual(clean(got.suit), clean(viaApi));
  assert.equal((await C.loadSuitDetail(a.sku)).status, "ok");
  for (const key of [String(draft._id), draft.sku, "507f1f77bcf86cd799439011", "nonsense", "%E0%A4%A"]) assert.equal((await C.loadSuitDetail(key)).status, "notfound", key);
});

test("hero banner: same as GET /api/hero-banner; { banner: null } when none is active", async () => {
  assert.deepEqual(await C.loadActiveHeroBanner(), { banner: null });
  await Banner.create({ title: "T", subtitle: "S", image: u(9), buttonText: "B", buttonLink: "/x", isActive: true });
  const api = (await json(await R.hero.GET(await makeReq("/api/hero-banner", { ip: ip() })))).body.data;
  assert.deepEqual(clean((await C.loadActiveHeroBanner()).banner), clean(api));
});

test("sitemap source: published suits only", async () => {
  const a = await mk({ name: "A" }); await mk({ name: "D", status: "draft" }); await mk({ name: "Z", status: "archived" });
  const rows = await C.loadSitemapSuits();
  assert.deepEqual(rows.map((r) => r.id), [String(a._id)]);
  assert.ok(rows[0].updatedAt instanceof Date);
});
