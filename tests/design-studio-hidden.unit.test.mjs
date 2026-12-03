import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(f, "utf8");

test("Handwork is hidden from the public catalogue: 12 categories, 137 styles, no Handwork design anywhere public", async () => {
  const { buildDesignStudioFallback, getFallbackDesigns, getFallbackCategoryBySlug, getFallbackSubcategoryBySlug } = await import("../src/data/designStudioFallback.ts");
  const { PUBLIC_DESIGN_STUDIO_CATALOG, HIDDEN_DESIGN_CATEGORY_SLUGS, HIDDEN_DESIGN_STYLE_KEYS, isHiddenDesignCategory, categorySlugOf } = await import("../src/data/designStudioHidden.ts");
  assert.deepEqual([...HIDDEN_DESIGN_CATEGORY_SLUGS], ["handwork-designs"]);
  const { categories, subcategories, designs } = buildDesignStudioFallback();
  // nothing is deleted: the full catalogue (what Admin and the seed use) still has all 13 / 149 / 26
  assert.equal(categories.length, 13); assert.equal(subcategories.length, 149); assert.equal(designs.length, 26);
  // the public view
  assert.equal(categories.filter((c) => c.isActive).length, 12);
  assert.equal(subcategories.filter((s) => s.isActive).length, 137);
  assert.equal(PUBLIC_DESIGN_STUDIO_CATALOG.length, 12);
  assert.equal(PUBLIC_DESIGN_STUDIO_CATALOG.reduce((n, c) => n + c.subcategories.length, 0), 137);
  assert.equal(getFallbackDesigns().length, 24);
  assert.equal(getFallbackDesigns({ trending: true }).some((d) => d.categorySlug === "handwork-designs"), false);
  assert.equal(getFallbackCategoryBySlug("handwork-designs"), null);
  // clearly handwork-specific styles in otherwise public categories are hidden; machine-embroidery / decorative styles stay
  assert.deepEqual([...HIDDEN_DESIGN_STYLE_KEYS].sort(), ["bridal-designs/zardosi-work", "sleeves-designs/handwork-sleeves"]);
  assert.equal(getFallbackSubcategoryBySlug("sleeves-designs", "handwork-sleeves"), null);
  assert.equal(getFallbackSubcategoryBySlug("bridal-designs", "zardosi-work"), null);
  for (const [c, st] of [["neck-designs", "embroidery-neck"], ["back-neck-designs", "heavy-embroidery-back"], ["lace-border-designs", "embroidery-border"], ["party-wear-designs", "sequence-work-dress"], ["bridal-designs", "stone-work"]]) assert.ok(getFallbackSubcategoryBySlug(c, st), `${c}/${st} stays public`);
  assert.equal(categories.find((c) => c.slug === "sleeves-designs").subcategoryCount, 15);
  assert.equal(categories.find((c) => c.slug === "bridal-designs").subcategoryCount, 11);
  // no public description claims handwork
  for (const c of categories.filter((x) => x.isActive)) assert.doesNotMatch(c.description, /hand ?work|hand[- ]?embroider|zardosi|aari|cutdana/i, c.slug);
  for (const c of PUBLIC_DESIGN_STUDIO_CATALOG) assert.doesNotMatch(c.description, /hand ?work|hand[- ]?embroider|zardosi/i, c.slug);
  assert.equal(getFallbackSubcategoryBySlug("handwork-designs", "zardosi"), null);
  assert.ok(getFallbackCategoryBySlug("neck-designs"));
  assert.equal(isHiddenDesignCategory("handwork-designs"), true); assert.equal(isHiddenDesignCategory("neck-designs"), false); assert.equal(isHiddenDesignCategory(undefined), false);
  assert.equal(categorySlugOf({ slug: "x" }), "x"); assert.equal(categorySlugOf("y"), "y"); assert.equal(categorySlugOf(null), undefined);
});

test("the public API, pages and sitemap use the hidden-category rule; Admin (?all=true) and the seed keep the full data", () => {
  for (const f of ["categories", "subcategories", "designs"]) {
    const src = read(`src/app/api/design-studio/${f}/route.ts`);
    assert.match(src, /isHiddenDesign(Category|Style)/, `${f} route filters hidden categories and styles`);
    assert.match(src, /listAll \?|!listAll/, `${f} route keeps the Admin listing`);
  }
  for (const f of ["src/app/design-studio/[category]/page.tsx", "src/app/design-studio/[category]/[subcategory]/page.tsx", "src/app/sitemap.ts"]) {
    const src = read(f);
    assert.match(src, /PUBLIC_DESIGN_STUDIO_CATALOG/); assert.doesNotMatch(src, /(?<!PUBLIC_)DESIGN_STUDIO_CATALOG/);
  }
  assert.match(read("src/app/api/design-studio/seed/route.ts"), /DESIGN_STUDIO_CATALOG|designStudioFallback/);
});
