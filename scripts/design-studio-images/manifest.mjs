#!/usr/bin/env node
// READ-ONLY. Builds the work list for the Design Studio images: one slot per existing category cover (13) and per existing style (149),
// joined with its visual brief and its CURRENT image (flagging images shared by several styles). Reads the public API only.
//   node scripts/design-studio-images/manifest.mjs [--source https://sararoyalboutique.com] [--out ../design-studio-assets/manifest.json]
import fs from "node:fs"; import { CATEGORIES, EXCLUDED_CATEGORIES, EXCLUDED_STYLES, briefFor, coverBriefFor } from "./styles.mjs";
const arg = (n, d) => { const i = process.argv.indexOf(n); return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const source = arg("--source", "https://sararoyalboutique.com").replace(/\/$/, ""); const out = arg("--out", new URL("../../../design-studio-assets/manifest.json", import.meta.url).pathname);
const get = async (p) => (await (await fetch(`${source}/api/${p}`, { headers: { "User-Agent": "design-studio-manifest" } })).json()).data;
const [allCats, allSubs, allDesigns] = await Promise.all([get("design-studio/categories"), get("design-studio/subcategories"), get("design-studio/designs")]);
// Categories the boutique does not offer are excluded here (even while the live API still lists them).
const skip = (slug) => EXCLUDED_CATEGORIES.includes(slug);
const cats = allCats.filter((c) => !skip(c.slug)); const subs = allSubs.filter((s) => !skip(s.categorySlug) && !EXCLUDED_STYLES.includes(`${s.categorySlug}/${s.slug}`)); const designs = allDesigns.filter((d) => !skip(d.categorySlug) && !EXCLUDED_STYLES.includes(`${d.categorySlug}/${d.subcategorySlug}`));
const used = new Map(); for (const u of [...cats.map((c) => c.image), ...subs.map((s) => s.image)]) used.set(u, (used.get(u) ?? 0) + 1);
const slots = []; const problems = [];
for (const c of cats) {
  const brief = coverBriefFor(c.slug); if (!brief) problems.push(`no brief for category ${c.slug}`);
  slots.push({ slot: `${c.slug}/_cover`, kind: "category", categoryId: c.id, categorySlug: c.slug, name: c.name, current: c.image, sharedBy: used.get(c.image) ?? 1, brief, file: `${c.slug}/_cover.webp`, alt: `${c.name} — Sara Royal Boutique design catalogue cover` });
  for (const s of subs.filter((x) => x.categorySlug === c.slug)) {
    const b = briefFor(c.slug, s.slug); if (!b) problems.push(`no brief for style ${c.slug}/${s.slug}`);
    slots.push({ slot: `${c.slug}/${s.slug}`, kind: "style", categoryId: c.id, subcategoryId: s.id, categorySlug: c.slug, styleSlug: s.slug, name: s.name, categoryName: c.name, current: s.image, sharedBy: used.get(s.image) ?? 1, brief: b, file: `${c.slug}/${s.slug}.webp`, alt: `${s.name} — ${c.name} style reference, Sara Royal Boutique` });
  }
}
const known = new Set(subs.map((s) => `${s.categorySlug}/${s.slug}`)); for (const [cs, c] of Object.entries(CATEGORIES)) if (!skip(cs)) for (const ss of Object.keys(c.styles).filter((x) => !EXCLUDED_STYLES.includes(`${cs}/${x}`))) if (!known.has(`${cs}/${ss}`)) problems.push(`brief for a style that does not exist: ${cs}/${ss}`);
const summary = { excludedCategories: EXCLUDED_CATEGORIES, excludedStyles: EXCLUDED_STYLES, categories: cats.length, styles: subs.length, designs: designs.length, slots: slots.length, distinctCurrentImages: used.size, stylesSharingAnImage: slots.filter((s) => s.kind === "style" && s.sharedBy > 1).length, problems };
// reassigned images (design-studio-assets/reassignments.json): note where a slot's image really came from
const rp = out.replace(/[^/]+$/, "reassignments.json");
if (fs.existsSync(rp)) for (const r of JSON.parse(fs.readFileSync(rp, "utf8")).reassignments) { const sl = slots.find((x) => x.slot === r.slot); if (sl) sl.imageSource = { reassignedFrom: r.fromSlot, batch: r.batch, reason: r.reason }; }
fs.mkdirSync(out.replace(/\/[^/]+$/, ""), { recursive: true }); fs.writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString(), source, summary, slots, designs: designs.map((d) => ({ id: d.id, title: d.title, categorySlug: d.categorySlug, subcategorySlug: d.subcategorySlug, trending: d.trending, featured: d.featured, newArrival: d.newArrival, bridalSpecial: d.bridalSpecial, thumbnailImage: d.thumbnailImage })) }, null, 1));
console.log(JSON.stringify(summary, null, 1));
