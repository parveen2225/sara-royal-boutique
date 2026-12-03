// Server-side readers of the PUBLIC catalogue for pages (Home, suit page, sitemap). They run the same queries and use the same
// serialisers as the public API routes (app/api/suits, app/api/hero-banner), so a page and the app/website API always agree on
// names, prices, discounts, designs and stock. Read-only. Every reader returns null when the database cannot be reached
// (a build without a database, an outage): callers then fall back to loading in the browser as before.
import { cache } from "react";
import { unstable_cache } from "next/cache";
import connectMongo, { isMongoConfigured } from "@/lib/mongodb";
import UnstitchedSuit from "@/models/UnstitchedSuit";
import SuitCategory from "@/models/SuitCategory"; // also registers the model populate("categoryIds") needs
import HeroBanner from "@/models/HeroBanner";
import { formatHeroBanner } from "@/lib/api/utils";
import { toPublicDetail, toPublicListItem } from "@/lib/publicSuits";
import { isObjectId } from "@/lib/validation";
import type { PublicCategory, PublicSuitDetail, PublicSuitListItem, SuitList } from "@/lib/shopApi";
import type { HeroBanner as HeroBannerType } from "@/lib/admin/types";

const SORTS = { newest: { createdAt: -1, _id: -1 } } as const;
const DB_WAIT_MS = 6000;

const json = <T,>(v: unknown) => JSON.parse(JSON.stringify(v)) as T; // plain, serialisable data for client components

/** A slow or unreachable database must never hang a page or a build. */
async function guarded<T>(work: () => Promise<T>): Promise<T | null> {
  if (!isMongoConfigured()) return null;
  try {
    return await Promise.race([work(), new Promise<null>((resolve) => setTimeout(() => resolve(null), DB_WAIT_MS))]);
  } catch (error) {
    console.error("[publicCatalog]", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Published suits, newest first, optionally only the featured ones (same filter as GET /api/suits). */
export async function loadSuitList(opts: { limit: number; featured?: boolean }): Promise<PublicSuitListItem[] | null> {
  return guarded(async () => {
    await connectMongo();
    const filter: Record<string, unknown> = { status: "published" };
    if (opts.featured) filter.featured = true;
    const docs = await UnstitchedSuit.find(filter).sort(SORTS.newest).limit(Math.min(48, Math.max(1, opts.limit))).populate("categoryIds", "name slug active").lean();
    return json<PublicSuitListItem[]>(docs.map((d) => toPublicListItem(d as never)));
  });
}

/** What the Collections page needs to draw its DEFAULT view (page 1, newest first, no search or category) on the server. */
export type CollectionsSeed = { list: SuitList; categories: PublicCategory[] };
export const COLLECTIONS_PAGE_SIZE = 12; // the page's own page size (SuitCollectionsPage PAGE_SIZE)

/** The uncached read (database unavailable = null). Exported so tests can compare it with the public API. */
export const readCollectionsSeed = () =>
  guarded(async () => {
    await connectMongo();
    const filter = { status: "published" };
    const [total, docs, cats] = await Promise.all([
      UnstitchedSuit.countDocuments(filter),
      UnstitchedSuit.find(filter).sort(SORTS.newest).limit(COLLECTIONS_PAGE_SIZE).populate("categoryIds", "name slug active").lean(),
      SuitCategory.find({ active: true }).sort({ displayOrder: 1, name: 1 }).select("name slug description").lean(),
    ]);
    return json<CollectionsSeed>({
      list: { items: docs.map((d) => toPublicListItem(d as never)), total, page: 1, limit: COLLECTIONS_PAGE_SIZE, pages: Math.max(1, Math.ceil(total / COLLECTIONS_PAGE_SIZE)) },
      categories: cats.map((c) => ({ id: String(c._id), name: c.name, slug: c.slug, description: c.description })),
    });
  });

// Shared between visitors and server instances for a minute, so the page does not query the database on every visit. Throws instead of
// returning null, so an outage is never remembered as "no suits".
const cachedCollectionsSeed = unstable_cache(
  async (): Promise<CollectionsSeed> => {
    const seed = await readCollectionsSeed();
    if (!seed) throw new Error("catalogue unavailable");
    return seed;
  },
  ["collections-default-view-v1"],
  { revalidate: 60 },
);

/**
 * The same data GET /api/suits (page 1, 12, newest) and GET /api/suit-categories return, read on the server so the Collections page's
 * default view is in the first HTML. null = database unavailable (the page then loads in the browser as before).
 */
export async function loadCollectionsSeed(): Promise<CollectionsSeed | null> {
  try {
    return await cachedCollectionsSeed();
  } catch {
    return null;
  }
}

export type SuitLookup = { status: "ok"; suit: PublicSuitDetail } | { status: "notfound" } | null;

/** One published suit by id or SKU with its related suits (same lookup and shape as GET /api/suits/:id). null = database unavailable. */
export const loadSuitDetail = cache(async (rawKey: string): Promise<SuitLookup> => {
  let key = "";
  try { key = decodeURIComponent(rawKey ?? "").trim(); } catch { return { status: "notfound" }; }
  const lookup = isObjectId(key) ? { _id: key } : /^SR-\d{4,}$/i.test(key) ? { sku: String(key).toUpperCase() } : null;
  if (!lookup) return { status: "notfound" };
  return guarded(async () => {
    await connectMongo();
    const suit = await UnstitchedSuit.findOne({ ...lookup, status: "published" }).populate("categoryIds", "name slug active").lean();
    if (!suit) return { status: "notfound" as const };
    const catIds = (suit.categoryIds as unknown as { _id: unknown }[]).map((c) => c._id);
    const related = await UnstitchedSuit.find({ status: "published", _id: { $ne: suit._id }, ...(catIds.length ? { categoryIds: { $in: catIds } } : {}) })
      .sort({ createdAt: -1 }).limit(4).populate("categoryIds", "name slug active").lean();
    return { status: "ok" as const, suit: json<PublicSuitDetail>({ ...toPublicDetail(suit as never), related: related.map((r) => toPublicListItem(r as never)) }) };
  });
});

/** The active hero banner, or { banner: null } when there is none (same query as GET /api/hero-banner). */
export async function loadActiveHeroBanner(): Promise<{ banner: HeroBannerType | null } | null> {
  return guarded(async () => {
    await connectMongo();
    const banner = await HeroBanner.findOne({ isActive: true }).sort({ createdAt: -1 }).lean();
    return { banner: banner ? json<HeroBannerType>(formatHeroBanner(banner)) : null };
  });
}

/** Published suits for the sitemap: id + last change. */
export async function loadSitemapSuits(): Promise<{ id: string; updatedAt: Date | null }[] | null> {
  return guarded(async () => {
    await connectMongo();
    const docs = await UnstitchedSuit.find({ status: "published" }).select("_id updatedAt").sort({ createdAt: -1 }).limit(5000).lean();
    return docs.map((d) => ({ id: String(d._id), updatedAt: d.updatedAt ? new Date(d.updatedAt as Date) : null }));
  });
}
