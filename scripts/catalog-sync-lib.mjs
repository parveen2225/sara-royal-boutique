// Read-only catalogue preview: copy the LIVE public product catalogue into a LOCAL development database so the website
// and the mobile app can be tested against real products without any access to production.
//
// Guarantees (each one is covered by tests/catalog-sync.unit.test.mjs):
//   * The source is only ever read with HTTPS GET requests to the PUBLIC product API (/api/suit-categories, /api/suits,
//     /api/suits/:id). No credentials, cookies, POST/PUT/PATCH/DELETE, and nothing outside /api/suits* and /api/suit-categories.
//   * The destination must be a MongoDB on this machine (127.0.0.1 / localhost). Anything else is refused before connecting.
//   * The sample-data database (sara_dev) is never overwritten: the preview lives in its own database (default sara_preview).
//   * The boutique's real WhatsApp number is NOT copied (a placeholder is used), so a test checkout can never message the shop.
//   * Customers, orders, inquiries and admin data are never read or copied. Photos stay on the live image CDN (read-only).
import { ObjectId } from "mongodb";

export const DEFAULT_SOURCE = "https://sararoyalboutique.com";
export const DEFAULT_PREVIEW_DB = "sara_preview";
export const SAMPLE_DB = "sara_dev";
export const PLACEHOLDER_WHATSAPP = "919999999999";
const OBJECT_ID = /^[a-f\d]{24}$/i;

// ---------------------------------------------------------------- guards
/** https origin only, no credentials / path / query. */
export function assertSource(raw) {
  let u;
  try { u = new URL(raw); } catch { throw new Error(`Invalid source URL: ${raw}`); }
  if (u.protocol !== "https:" || u.username || u.password || u.search || u.hash || (u.pathname !== "/" && u.pathname !== "")) throw new Error("The source must be a plain https origin, e.g. https://sararoyalboutique.com");
  return u.origin;
}

/** Only these public, read-only product endpoints may be requested from the source. */
export const isAllowedSourcePath = (path) => /^\/api\/suit-categories$/.test(path) || /^\/api\/suits(\/[a-f\d]{24})?(\?[A-Za-z0-9_=&.-]*)?$/.test(path);

/** Destination: a MongoDB on this machine, and never the sample-data database. */
export function assertLocalTarget(uri, dbName) {
  if (!/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\/?$/i.test(uri)) throw new Error("Refusing to write: the destination database must be on this machine (127.0.0.1 / localhost).");
  if (!/^[A-Za-z0-9_]{1,40}$/.test(dbName)) throw new Error("Invalid database name.");
  if (dbName === SAMPLE_DB) throw new Error(`Refusing to overwrite the sample-data database "${SAMPLE_DB}"; use a separate database such as "${DEFAULT_PREVIEW_DB}".`);
}

// ---------------------------------------------------------------- reading the live catalogue (GET only)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** `local: true` reads the LOCAL dev backend (http://localhost:<port>) for comparisons; otherwise the https source. */
export function makeReader(source, { delayMs = 450, timeoutMs = 30000, fetchImpl = fetch, local = false } = {}) {
  if (local && !/^http:\/\/(?:localhost|127\.0\.0\.1):\d{2,5}$/.test(source)) throw new Error("A local reader may only target http://localhost:<port>.");
  const origin = local ? source : assertSource(source);
  return async function get(path) {
    if (!isAllowedSourcePath(path)) throw new Error(`Refusing to request ${path}: not a public product endpoint.`);
    let lastError;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        await sleep(delayMs); // polite: well below the API's rate limit
        const res = await fetchImpl(`${origin}${path}`, { method: "GET", headers: { Accept: "application/json", "User-Agent": "sara-dev-catalog-sync/1.0" }, redirect: "error", credentials: "omit", signal: AbortSignal.timeout(timeoutMs) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = await res.json();
        if (!body || typeof body !== "object" || !("data" in body)) throw new Error("unexpected response shape");
        return body.data;
      } catch (e) { lastError = e; if (attempt < 3) await sleep(1000 * attempt); }
    }
    throw new Error(`GET ${path} failed: ${lastError instanceof Error ? lastError.message : lastError}`);
  };
}

/** Every published suit, as the public detail payload (variants, photos, description, stock). */
export async function readLiveCatalogue(get, log = () => {}) {
  const categories = await get("/api/suit-categories");
  const rows = [];
  for (let page = 1; ; page++) {
    const d = await get(`/api/suits?limit=48&page=${page}`);
    rows.push(...d.items);
    log(`  listed page ${page}/${d.pages} (${rows.length}/${d.total} suits)`);
    if (page >= d.pages) break;
  }
  const details = [];
  for (const row of rows) details.push(await get(`/api/suits/${row.id}`));
  return { categories: Array.isArray(categories) ? categories : [], listed: rows, details };
}

// ---------------------------------------------------------------- mapping the public payload back to documents
const img = (url) => ({ url, publicId: "" }); // publicId "" = the local copy never owns (or deletes) a live photo
const oid = (id) => { if (!OBJECT_ID.test(id)) throw new Error(`Invalid id in the source data: ${id}`); return new ObjectId(id); };

export function buildSuitDoc(d, now = new Date()) {
  const variants = (d.variants ?? []).map((v) => ({ _id: oid(v.id), code: v.code, images: (v.images ?? []).map(img), stock: Math.max(0, v.maxQuantity | 0) }));
  const stock = variants.length ? variants.reduce((s, v) => s + v.stock, 0) : Math.max(0, d.maxQuantity | 0);
  const seq = variants.reduce((m, v) => Math.max(m, Number(/-V(\d+)$/.exec(v.code)?.[1] ?? 0)), 0);
  return {
    _id: oid(d.id), sku: d.sku, name: d.name, description: d.description ?? "", details: d.details ?? "", fabric: d.fabric ?? "", color: d.color ?? "",
    originalPricePaise: d.originalPricePaise, salePricePaise: d.salePricePaise, stock,
    categoryIds: (d.categories ?? []).map((c) => oid(c.id)),
    fabricImages: (d.fabricImages ?? []).map(img), referenceImages: (d.referenceImages ?? []).map(img),
    variants, variantSeq: seq, featured: Boolean(d.featured), status: "published",
    createdAt: d.createdAt ? new Date(d.createdAt) : now, updatedAt: now, __v: 0,
  };
}

export function buildCategoryDocs(categories, details, now = new Date()) {
  const byId = new Map();
  for (const c of categories) byId.set(c.id, c);
  for (const d of details) for (const c of d.categories ?? []) if (!byId.has(c.id)) byId.set(c.id, c);
  return [...byId.values()].map((c, i) => ({ _id: oid(c.id), name: c.name, slug: c.slug, description: c.description ?? "", active: true, displayOrder: i + 1, createdAt: now, updatedAt: now }));
}

export const buildSettings = (boutiqueName, now = new Date()) => ({ key: "main", whatsappNumber: PLACEHOLDER_WHATSAPP, boutiqueName: boutiqueName || "Sara Royal Boutique", updatedAt: now });

// ---------------------------------------------------------------- writing (local only)
/** Replaces the CATALOGUE (suits + categories) of the local preview database. Orders / customers / admins there are kept. */
export async function writeLocalCatalogue(db, catalogue, { boutiqueName = "" } = {}) {
  const now = new Date();
  const suits = catalogue.details.map((d) => buildSuitDoc(d, now));
  // keep the live order (newest first) even if createdAt values are missing / equal
  suits.forEach((s, i) => { if (!catalogue.details[i].createdAt) s.createdAt = new Date(now.getTime() - i * 60_000); });
  const cats = buildCategoryDocs(catalogue.categories, catalogue.details, now);
  await db.collection("unstitchedsuits").deleteMany({});
  await db.collection("suitcategories").deleteMany({});
  if (cats.length) await db.collection("suitcategories").insertMany(cats);
  if (suits.length) await db.collection("unstitchedsuits").insertMany(suits);
  const maxSku = suits.reduce((m, s) => Math.max(m, Number(/^SR-(\d+)$/.exec(s.sku)?.[1] ?? 0)), 0);
  await db.collection("counters").updateOne({ _id: "suit-sku" }, { $set: { seq: maxSku } }, { upsert: true });
  await db.collection("sitesettings").updateOne({ key: "main" }, { $set: buildSettings(boutiqueName, now), $setOnInsert: { createdAt: now } }, { upsert: true });
  return { suits: suits.length, categories: cats.length, variants: suits.reduce((n, s) => n + s.variants.length, 0), maxSku };
}

// ---------------------------------------------------------------- comparing two catalogues (live vs local preview)
const LIST_KEYS = ["id", "sku", "name", "fabric", "color", "originalPricePaise", "salePricePaise", "discountPercent", "inStock", "maxQuantity", "cover", "images", "imageCount", "imageVariants", "featured", "variantCount"];
const DETAIL_KEYS = ["description", "details", "fabricImages", "referenceImages", "variants"];

/** Differences between two {listed, details} catalogues. Empty array = identical for everything customers see. */
export function compareCatalogues(a, b) {
  const out = [];
  const bySku = (rows) => new Map(rows.map((r) => [r.sku, r]));
  const la = bySku(a.listed), lb = bySku(b.listed), da = bySku(a.details), db = bySku(b.details);
  const skusA = [...la.keys()], skusB = [...lb.keys()];
  for (const s of skusA) if (!lb.has(s)) out.push(`${s}: missing in the second catalogue`);
  for (const s of skusB) if (!la.has(s)) out.push(`${s}: only in the second catalogue`);
  if (skusA.join() !== skusB.join() && skusA.length === skusB.length && skusA.every((s) => lb.has(s))) out.push(`order differs: ${skusA.join(",")} vs ${skusB.join(",")}`);
  for (const s of skusA) {
    if (!lb.has(s)) continue;
    for (const k of LIST_KEYS) if (JSON.stringify(la.get(s)[k]) !== JSON.stringify(lb.get(s)[k])) out.push(`${s}.${k}: ${JSON.stringify(la.get(s)[k])?.slice(0, 70)} != ${JSON.stringify(lb.get(s)[k])?.slice(0, 70)}`);
    for (const k of DETAIL_KEYS) if (JSON.stringify(da.get(s)?.[k]) !== JSON.stringify(db.get(s)?.[k])) out.push(`${s}.${k} differs`);
  }
  return out;
}

export const summarise = (details) => details.map((d) => `${d.sku.padEnd(8)} ${d.name.slice(0, 40).padEnd(40)} ₹${String(d.salePricePaise / 100).padStart(5)} (was ₹${d.originalPricePaise / 100})  stock ${String(d.maxQuantity).padStart(2)}  designs ${d.variantCount}  photos ${d.imageCount}`).join("\n");
