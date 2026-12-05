import connectMongo, { isMongoConfigured } from "@/lib/mongodb";
import DesignCategory from "@/models/DesignCategory";
import DesignSubcategory from "@/models/DesignSubcategory";
import { approvedOnlyMode, isApprovedImage, isHiddenDesignCategory, isHiddenDesignStyle } from "@/data/designStudioHidden";

/**
 * Approved-only preview mode (see data/designStudioHidden.ts): a style whose picture is not approved yet is not public, so its page
 * answers 404 exactly like a hidden style does. Outside the preview mode this always returns true and runs no query.
 * If the database cannot be read the page is allowed (the API routes decide what the lists show).
 */
export async function isStylePubliclyVisible(categorySlug: string, styleSlug: string): Promise<boolean> {
  if (!approvedOnlyMode() || !isMongoConfigured()) return true;
  try {
    await connectMongo();
    const cat = await DesignCategory.findOne({ slug: categorySlug }).select("_id").lean();
    if (!cat) return true; // not a database category: leave it to the static catalogue
    const style = await DesignSubcategory.findOne({ categoryId: cat._id, slug: styleSlug }).select("image isActive").lean();
    if (!style) return true;
    return style.isActive !== false && isApprovedImage(style.image);
  } catch {
    return true;
  }
}

/**
 * The category slugs ("neck-designs") and style keys ("neck-designs/round-neck") that are publicly available in the approved-only preview.
 * Returns null when the preview mode is off (nothing is filtered, no query runs: production behaviour is unchanged).
 * When the mode is on but the database cannot be read it returns EMPTY sets, so the sitemap never advertises URLs that may 404.
 */
export async function loadPublicDesignStudioKeys(): Promise<{ categories: Set<string>; styles: Set<string> } | null> {
  if (!approvedOnlyMode()) return null;
  const out = { categories: new Set<string>(), styles: new Set<string>() };
  if (!isMongoConfigured()) return out;
  try {
    await connectMongo();
    const cats = await DesignCategory.find({ isActive: true }).select("slug image").lean();
    const shown = cats.filter((c) => !isHiddenDesignCategory(c.slug) && isApprovedImage(c.image));
    shown.forEach((c) => out.categories.add(c.slug));
    const bySlug = new Map(shown.map((c) => [String(c._id), c.slug]));
    const styles = await DesignSubcategory.find({ isActive: true, categoryId: { $in: shown.map((c) => c._id) } }).select("slug image categoryId").lean();
    for (const s of styles) {
      const cat = bySlug.get(String(s.categoryId));
      if (cat && !isHiddenDesignStyle(cat, s.slug) && isApprovedImage(s.image)) out.styles.add(`${cat}/${s.slug}`);
    }
  } catch {
    return { categories: new Set(), styles: new Set() };
  }
  return out;
}
