import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { BUSINESS, addressLines, formatPhoneDisplay, usablePhone } from "../src/lib/business.ts";
import { breadcrumbJsonLd, jsonLdString, localBusinessJsonLd, productJsonLd, suitListJsonLd } from "../src/lib/seo.ts";
const robotsMod = await import("../src/app/robots.ts");
const robots = typeof robotsMod.default === "function" ? robotsMod.default : robotsMod.default.default;

const B = "https://sararoyalboutique.com";
const suit = (over = {}) => ({ id: "6b0d6743297a28b18ef25116", sku: "SR-0007", name: "Bhaukaal Premium Pashmina", description: "Elegant printed Pashmina.", fabric: "Printed Pashmina", color: "4", salePricePaise: 104900, inStock: true, cover: "https://res.cloudinary.com/demo/image/upload/v1/a.jpg", fabricImages: ["https://res.cloudinary.com/demo/image/upload/v1/a.jpg", "http://insecure.example/b.jpg"], variants: [{ cover: "https://res.cloudinary.com/demo/image/upload/v1/c.jpg" }], categories: [{ name: "Winter Collection" }], ...over });

test("Product data: price, stock and photos come from the suit; nothing is invented", () => {
  const p = productJsonLd(suit(), B);
  assert.equal(p["@type"], "Product");
  assert.equal(p.offers.price, "1049.00");
  assert.equal(p.offers.priceCurrency, "INR");
  assert.equal(p.offers.availability, "https://schema.org/InStock");
  assert.equal(p.url, `${B}/suits/6b0d6743297a28b18ef25116`);
  assert.deepEqual(p.image, ["https://res.cloudinary.com/demo/image/upload/v1/a.jpg", "https://res.cloudinary.com/demo/image/upload/v1/c.jpg"]); // https only, no duplicates
  assert.equal(p.material, "Printed Pashmina");
  assert.equal(p.color, undefined, 'a bare "4" is the number of designs, not a colour');
  assert.equal(productJsonLd(suit({ inStock: false }), B).offers.availability, "https://schema.org/OutOfStock");
  const text = JSON.stringify(p);
  for (const banned of ["aggregateRating", "review", "ratingValue", "priceValidUntil", "gtin", "mpn"]) assert.ok(!text.includes(banned), banned);
});

test("Product data leaves out fields that have no real value", () => {
  const p = productJsonLd(suit({ description: "", fabric: "", color: "Rose", categories: [], fabricImages: [], variants: [], cover: undefined }), B);
  for (const k of ["description", "material", "category", "image"]) assert.equal(k in p, false, k);
  assert.equal(p.color, "Rose");
});

test("Local business: address and hours are the boutique's own published ones; no rating, price range, geo or certificate", () => {
  const g = localBusinessJsonLd("919988854440", B)["@graph"];
  const b = g.find((x) => x["@type"] === "ClothingStore");
  assert.equal(b.name, "Sara Royal Boutique");
  assert.equal(b.telephone, "+919988854440");
  assert.deepEqual({ ...b.address }, { "@type": "PostalAddress", ...BUSINESS.address });
  assert.equal(b.address.postalCode, "140301");
  assert.equal(b.openingHoursSpecification.length, 2);
  assert.deepEqual(b.openingHoursSpecification[1], { "@type": "OpeningHoursSpecification", dayOfWeek: ["Sunday"], opens: "11:00", closes: "19:00" });
  const text = JSON.stringify(g);
  for (const banned of ["aggregateRating", "ratingValue", "reviewCount", "priceRange", "geo", "latitude", "Udyam", "UDYAM"]) assert.ok(!text.includes(banned), banned);
  assert.ok(g.some((x) => x["@type"] === "WebSite"));
});

test("a placeholder or missing phone number is never published or shown", () => {
  for (const bad of ["919999999999", "", null, undefined, "12345", "9999999999"]) {
    assert.equal(usablePhone(bad), null, String(bad));
    assert.equal(formatPhoneDisplay(bad), "");
  }
  assert.equal("telephone" in localBusinessJsonLd("919999999999", B)["@graph"][0], false);
  assert.equal(formatPhoneDisplay("919988854440"), "+91 99888 54440");
  assert.deepEqual(addressLines(), ["H No. 270, Mata Gujri Avenue, Near S.K.R.M. College,", "Kharar, S.A.S. Nagar (Mohali), Punjab – 140301, India"]);
});

test("breadcrumbs, suit list and script escaping", () => {
  const bc = breadcrumbJsonLd([{ name: "Home", url: `${B}/` }, { name: "Collections", url: `${B}/collections` }]);
  assert.deepEqual(bc.itemListElement.map((i) => i.position), [1, 2]);
  const list = suitListJsonLd([{ id: "a1", name: "One" }, { id: "b2", name: "Two" }], B);
  assert.deepEqual(list.itemListElement.map((i) => i.url), [`${B}/suits/a1`, `${B}/suits/b2`]);
  assert.ok(!jsonLdString({ name: "</script><b>" }).includes("</script>"), "a value can never close the script tag");
  assert.deepEqual(JSON.parse(jsonLdString({ name: "</script>" })), { name: "</script>" });
});

test("robots.txt: public pages crawlable; admin, API, cart and account screens are not; sitemap announced", () => {
  const r = robots();
  const rule = [r.rules].flat()[0];
  assert.equal(rule.allow, "/");
  for (const p of ["/admin", "/api/", "/cart", "/my-account", "/login", "/signup"]) assert.ok(rule.disallow.includes(p), p);
  assert.equal(r.sitemap, `${B}/sitemap.xml`);
});

test("site-wide metadata: no irrelevant keywords, canonical per page, a real default share image", () => {
  const layout = fs.readFileSync("src/app/layout.tsx", "utf8");
  assert.doesNotMatch(layout, /Pakistani|women fashion/i);
  assert.match(layout, /canonical: "\.\/"/);
  assert.match(layout, /metadataBase/);
  assert.ok(fs.statSync("public/images/og-default.jpg").size > 10_000);
  const config = fs.readFileSync("next.config.ts", "utf8");
  assert.match(config, /X-Robots-Tag/);
});
