#!/usr/bin/env node
// Editorial update of the existing "Trending Designs" (the Admin 'trending' flag on existing designs). Dry run by default.
// Picks one design from each of eight DIFFERENT categories (complete outfits and craft, not neck/sleeve/pant components), gives it a clear
// title (the style name, no repeated category suffix) and a one-sentence description taken from the style brief. No popularity numbers,
// no new designs, no new categories or styles; slugs, ids, images, prices and every other flag stay as they are.
//   node scripts/design-studio-images/trending.mjs [--base http://localhost:3001]            # dry run: prints current vs proposed
//   ADMIN_EMAIL=… ADMIN_PASSWORD=… CONFIRM_TRENDING_UPDATE=yes node … --base <url> --apply   # applies through the Admin API
import { CATEGORIES, EXCLUDED_CATEGORIES, EXCLUDED_STYLES } from "./styles.mjs";
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : d; };
const base = arg("--base", "http://localhost:3001").replace(/\/$/, ""); const apply = process.argv.includes("--apply");
if (apply && process.env.CONFIRM_TRENDING_UPDATE !== "yes") { console.error("Refusing to apply: set CONFIRM_TRENDING_UPDATE=yes together with --apply."); process.exit(1); }
export const PICKS = [["bridal-designs", "bridal-lehenga"], ["anarkali-designs", "floor-length-anarkali"], ["punjabi-suit-designs", "patiala-suit"], ["party-wear-designs", "wedding-party-wear"],
  ["kurti-designs", "a-line-kurti"], ["dupatta-designs", "phulkari-dupatta"], ["simple-daily-wear-designs", "office-wear"], ["lace-border-designs", "golden-lace"]];
let cookie = ""; const call = async (m, p, b) => { const r = await fetch(`${base}/api/${p}`, { method: m, headers: { ...(b ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}) }, body: b ? JSON.stringify(b) : undefined }); const j = await r.json().catch(() => ({})); return { ok: r.ok, status: r.status, j, r }; };
if (apply) { const r = await call("POST", "auth/login", { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD }); if (!r.ok) throw new Error("admin login failed"); cookie = (r.r.headers.getSetCookie?.() ?? []).map((c) => c.split(";")[0]).join("; "); }
const list = (await call("GET", apply ? "design-studio/designs?all=true" : "design-studio/designs")).j.data.filter((d) => !EXCLUDED_CATEGORIES.includes(d.categorySlug) && !EXCLUDED_STYLES.includes(`${d.categorySlug}/${d.subcategorySlug}`)); // hidden categories are never touched
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const want = new Map(PICKS.map(([c, s]) => [`${c}/${s}`, { title: null }]));
const missing = PICKS.filter(([c, s]) => !list.some((d) => d.categorySlug === c && d.subcategorySlug === s)); if (missing.length) { console.error("No existing design for:", missing.map((m) => m.join("/")).join(", ")); process.exit(2); }
const changes = [];
for (const d of list) {
  const key = `${d.categorySlug}/${d.subcategorySlug}`; const pick = want.has(key);
  const styleName = d.subcategoryName; const desc = pick ? `${cap(CATEGORIES[d.categorySlug].styles[d.subcategorySlug])}.` : d.shortDescription;
  const next = { ...d, trending: pick, ...(pick ? { title: styleName, shortDescription: desc } : {}) };
  if (next.trending !== d.trending || next.title !== d.title || next.shortDescription !== d.shortDescription) changes.push({ before: d, after: next });
}
console.log(`${apply ? "[APPLY]" : "[DRY RUN]"} ${base} | designs ${list.length} | trending now ${list.filter((d) => d.trending).length} -> ${PICKS.length} (${new Set(PICKS.map((p) => p[0])).size} categories)`);
for (const c of changes) console.log(` ${c.after.trending ? "+" : "-"} ${c.before.categorySlug}/${c.before.subcategorySlug}: ${c.before.trending ? "trending" : "not trending"} -> ${c.after.trending ? "TRENDING" : "not trending"}${c.after.title !== c.before.title ? ` | title "${c.before.title}" -> "${c.after.title}"` : ""}`);
if (!apply) { console.log("Dry run: nothing was changed."); process.exit(0); }
let ok = 0; for (const c of changes) { const a = c.after; const r = await call("PUT", "design-studio/designs", { id: a.id, title: a.title, slug: a.slug, categoryId: a.categoryId, subcategoryId: a.subcategoryId, shortDescription: a.shortDescription, fullDescription: a.fullDescription, thumbnailImage: a.thumbnailImage, galleryImages: a.galleryImages, tags: a.tags, stitchingPrice: a.stitchingPrice, fabricRecommendation: a.fabricRecommendation, deliveryTimeline: a.deliveryTimeline, featured: a.featured, trending: a.trending, newArrival: a.newArrival, bridalSpecial: a.bridalSpecial, homepageShow: a.homepageShow, activeStatus: a.activeStatus, displayOrder: a.displayOrder, seoTitle: a.seoTitle, seoDescription: a.seoDescription, seoKeywords: a.seoKeywords }); if (r.ok) ok++; else console.error("failed", a.slug, r.status, r.j?.message); }
console.log(`Updated ${ok} of ${changes.length}.`);
