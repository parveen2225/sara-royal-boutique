import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const DIR = "src/components/common/Modal/DesignStudioLightboxModal/";
const tsx = fs.readFileSync(DIR + "DesignStudioLightboxModal.tsx", "utf8");
const scss = fs.readFileSync(DIR + "DesignStudioLightboxModal.scss", "utf8");

test("quick view modal: the Stitching Price / Fabric / Timeline cards and their styling are gone", () => {
  assert.doesNotMatch(tsx, /ds_lb_meta|stitchingPrice|fabricRecommendation|deliveryTimeline|Stitching Price|Timeline/);
  assert.doesNotMatch(scss, /_meta/);
  assert.match(tsx, /ds_lb_tags/); assert.match(tsx, /Get This Design Stitched/);
  assert.match(tsx, /buildDesignStudioWhatsAppUrl\(design\.title\)/, "the WhatsApp stitching action is unchanged");
});

test("quick view modal: Related Designs is a separate section, excludes the current design, and cannot overlap or overflow", () => {
  assert.match(tsx, /item\.id !== design\.id/, "the current design is never listed");
  assert.match(tsx, /<section className="ds_lb_related"/);
  assert.match(tsx, /fill/, "pictures fill a fixed-ratio frame instead of fixed width/height attributes");
  assert.match(scss, /_related_media \{[^}]*aspect-ratio: 4 \/ 5/s);
  assert.match(scss, /_related_grid \{[^}]*repeat\(4, minmax\(0, 1fr\)\)/s);
  assert.match(scss, /repeat\(2, minmax\(0, 1fr\)\)/, "two columns on phones");
  assert.doesNotMatch(scss, /position: sticky/, "a sticky gallery slid over the Related section");
});

test("quick view modal: one badge, and New only for a genuinely recent record", () => {
  assert.match(tsx, /primaryBadge\(design, now\)/);
  assert.doesNotMatch(tsx, /design\.newArrival &&|design\.trending &&/, "no stack of every flag");
});
