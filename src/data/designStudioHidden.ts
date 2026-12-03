import { DESIGN_STUDIO_CATALOG } from "@/data/designStudioCatalog";

/**
 * Design Studio content that Sara Royal Boutique does NOT offer as a service (hand embroidery / handwork). It stays in the database and in
 * the Admin list (nothing is deleted or renamed, so it can be restored), but never reaches the public website, the sitemap, the API's public
 * responses or the app.
 */
// Whole categories.
export const HIDDEN_DESIGN_CATEGORY_SLUGS: readonly string[] = ["handwork-designs"];

// Individual styles that are clearly handwork-specific: "<category slug>/<style slug>". Machine-embroidery and decorative styles stay public.
export const HIDDEN_DESIGN_STYLE_KEYS: readonly string[] = ["sleeves-designs/handwork-sleeves", "bridal-designs/zardosi-work"];

// Public wording that must not claim handwork. Applied to the public API and the static catalogue only; the stored text is untouched.
export const PUBLIC_CATEGORY_DESCRIPTIONS: Readonly<Record<string, string>> = {
  "bridal-designs": "Bridal lehenga, suit, reception, and ceremony outfits, stitched to your measurements.",
  "lace-border-designs": "Golden lace, gota patti, mirror lace, and decorative border references.",
};

export const publicCategoryDescription = (slug: unknown, stored: string): string =>
  (typeof slug === "string" && PUBLIC_CATEGORY_DESCRIPTIONS[slug]) || stored;

export const isHiddenDesignCategory = (slug: unknown): boolean =>
  typeof slug === "string" && HIDDEN_DESIGN_CATEGORY_SLUGS.includes(slug);

/** A style is hidden when its category is hidden or the style itself is listed. */
export const isHiddenDesignStyle = (categorySlug: unknown, styleSlug: unknown): boolean =>
  isHiddenDesignCategory(categorySlug) ||
  (typeof categorySlug === "string" && typeof styleSlug === "string" && HIDDEN_DESIGN_STYLE_KEYS.includes(`${categorySlug}/${styleSlug}`));

/** The slug of a category/style that may be a populated Mongo reference, a plain slug string, or missing. */
export const categorySlugOf = (ref: unknown): string | undefined => {
  if (typeof ref === "string") return ref;
  if (ref && typeof ref === "object" && "slug" in ref) {
    const s = (ref as { slug?: unknown }).slug;
    return typeof s === "string" ? s : undefined;
  }
  return undefined;
};

/** The static catalogue as the PUBLIC site sees it: without hidden categories or styles. (The seed route keeps using the full catalogue.) */
export const PUBLIC_DESIGN_STUDIO_CATALOG = DESIGN_STUDIO_CATALOG.filter((c) => !isHiddenDesignCategory(c.slug)).map((c) => ({
  ...c,
  description: publicCategoryDescription(c.slug, c.description),
  subcategories: c.subcategories.filter((s) => !isHiddenDesignStyle(c.slug, s.slug)),
}));
