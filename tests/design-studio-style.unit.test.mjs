import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (f) => fs.readFileSync(f, "utf8");

test("every style page shows its own reference picture, a WhatsApp enquiry and the other styles; no 'coming soon' dead end", () => {
  const page = read("src/components/boutique/DesignStudio/DesignSubcategoryPage.tsx");
  assert.match(page, /<DesignStylePanel /);
  assert.doesNotMatch(page, /coming soon/i);
  const panel = read("src/components/boutique/DesignStudio/DesignStylePanel.tsx");
  for (const re of [/Zoom the .* reference image/, /Stitch This Style/, /More \{category\.name\}/, /Style reference for inspiration\./, /DesignStudioLightboxModal/, /priority/]) assert.match(panel, re, String(re));
});

test("the seeded placeholder description is replaced by a real sentence; written descriptions are kept", async () => {
  const src = read("src/components/boutique/DesignStudio/DesignStylePanel.tsx");
  const m = src.match(/export const styleBlurb = [\s\S]*?\n};/);
  assert.ok(m, "styleBlurb exported");
  const styleBlurb = new Function(`${m[0].replace("export const styleBlurb =", "return").replace(/: Pick<[^>]*>/g, "").replace(/\): ?string/g, ")").replace(/category: Pick<[^>]*>/, "category")}`)();
  assert.match(styleBlurb({ name: "Boat Neck", description: "Boat Neck — Neck Designs design inspiration at Sara Royal Boutique." }, { name: "Neck Designs" }), /^Boat Neck from our Neck Designs collection\./);
  assert.equal(styleBlurb({ name: "Boat Neck", description: "A wide, shallow neckline." }, { name: "Neck Designs" }), "A wide, shallow neckline.");
});

test("Design Studio wording is editorial: no Gallery, no popularity claims; style and image counts are singular/plural correct", () => {
  const studio = read("src/components/boutique/DesignStudio/DesignStudioPage.tsx");
  assert.doesNotMatch(studio, /Inspiration Gallery|Hot Picks/);
  assert.match(studio, /Hand-picked by Sara Royal Boutique/);
  assert.match(studio, /=== 1 \? "style" : "styles"/);
  assert.doesNotMatch(studio + read("src/components/boutique/DesignStudio/DesignCategoryPage.tsx"), /most popular|best.?seller|customers love/i);
});

test("style and category images ask for sizes that match their columns (smaller downloads)", () => {
  for (const f of ["src/components/boutique/DesignStudio/DesignStudioPage.tsx", "src/components/boutique/DesignStudio/DesignCategoryPage.tsx"]) {
    assert.match(read(f), /sizes="\(max-width: 575px\) 50vw, \(max-width: 991px\) 33vw, \(max-width: 1399px\) 25vw, 17vw"/, f);
    assert.doesNotMatch(read(f), /sizes="\(max-width: 576px\) 100vw/, f);
  }
});

test("Design Studio data model and APIs are untouched (no new models, same routes)", () => {
  for (const f of ["src/models/Design.ts", "src/models/DesignCategory.ts", "src/models/DesignSubcategory.ts", "src/app/api/design-studio/categories/route.ts", "src/app/api/design-studio/subcategories/route.ts", "src/app/api/design-studio/designs/route.ts"]) assert.ok(fs.existsSync(f), f);
  const models = fs.readdirSync("src/models").filter((n) => /design/i.test(n)).sort();
  assert.deepEqual(models, ["Design.ts", "DesignCategory.ts", "DesignSubcategory.ts"]);
});
