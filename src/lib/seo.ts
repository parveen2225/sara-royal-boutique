// Structured data (schema.org JSON-LD) builders. Pure and unit-tested (tests/seo.unit.test.mjs).
// Rules: only facts that exist in the real data or on the boutique's own pages. No ratings, review counts, price ranges,
// geo coordinates or certifications are ever generated; a field with no real value is simply left out.
import { BUSINESS, usablePhone } from "@/lib/business";
import { displayColour } from "@/lib/suitDisplay";
import { publicSiteUrl, suitPublicUrl } from "@/lib/siteUrl";

type Json = Record<string, unknown>;

/** Serialises JSON-LD for a <script> tag: "<" is escaped so no value can ever close the tag. */
export const jsonLdString = (data: Json) => JSON.stringify(data).replace(/</g, "\\u003c");

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const plain = (s: string | undefined | null) => (s ?? "").replace(/\s+/g, " ").trim();
const rupees = (paise: number) => (paise / 100).toFixed(2);

export const DEFAULT_OG_IMAGE_PATH = "/images/og-default.jpg";

/**
 * Open Graph defaults shared by every page that sets its own `openGraph` (a page's openGraph replaces the site-wide one as a whole,
 * it is not merged). Title and description are left out on purpose: Next fills them in from the page's own title and description,
 * so a WhatsApp / Facebook preview of /about says "About Us", not the home page's title.
 */
export const OG_BASE = {
  type: "website" as const,
  siteName: BUSINESS.name,
  locale: "en_IN",
  images: [{ url: DEFAULT_OG_IMAGE_PATH, width: 1200, height: 630, alt: BUSINESS.name }],
};

/** Organization / local business on the home page. `phoneDigits` = the WhatsApp order number (placeholders are dropped). */
export function localBusinessJsonLd(phoneDigits?: string | null, base: string = publicSiteUrl()): Json {
  const tel = usablePhone(phoneDigits);
  const business: Json = {
    "@type": "ClothingStore",
    "@id": `${base}/#business`,
    name: BUSINESS.name,
    url: base,
    logo: `${base}/images/logo.png`,
    image: `${base}${DEFAULT_OG_IMAGE_PATH}`,
    description: "Unstitched ladies suit fabrics, custom ladies suit stitching and sewing classes in Kharar, Punjab.",
    address: { "@type": "PostalAddress", ...BUSINESS.address },
    openingHoursSpecification: BUSINESS.hours.map((h) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: [...h.days], opens: h.opens, closes: h.closes })),
    hasMap: BUSINESS.mapsUrl,
    sameAs: [BUSINESS.instagramUrl, BUSINESS.googleListingUrl],
    ...(tel ? { telephone: `+${tel}` } : {}),
  };
  const site: Json = { "@type": "WebSite", "@id": `${base}/#website`, url: base, name: BUSINESS.name, publisher: { "@id": `${base}/#business` }, inLanguage: "en-IN" };
  return { "@context": "https://schema.org", "@graph": [business, site] };
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: it.url })),
  };
}

export type SuitForSchema = {
  id: string; sku: string; name: string; description?: string; fabric?: string; color?: string;
  salePricePaise: number; inStock: boolean; cover?: string; fabricImages?: string[];
  variants?: { cover?: string }[]; categories?: { name: string }[];
};

/** Product with ONE offer for the suit's real price and real stock. Photos are the suit's own photos. */
export function productJsonLd(s: SuitForSchema, base: string = publicSiteUrl()): Json {
  const url = suitPublicUrl(s.id, base);
  const images = [...new Set([s.cover, ...(s.fabricImages ?? []), ...(s.variants ?? []).map((v) => v.cover)].filter((u): u is string => typeof u === "string" && /^https:\/\//.test(u)))].slice(0, 8);
  const colour = displayColour(s.color);
  const description = plain(s.description);
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: s.name,
    sku: s.sku,
    url,
    ...(description ? { description: clip(description, 500) } : {}),
    ...(images.length ? { image: images } : {}),
    brand: { "@type": "Brand", name: BUSINESS.name },
    ...(s.fabric?.trim() ? { material: s.fabric.trim() } : {}),
    ...(colour ? { color: colour } : {}),
    ...(s.categories?.[0]?.name ? { category: s.categories[0].name } : {}),
    offers: {
      "@type": "Offer",
      url,
      priceCurrency: "INR",
      price: rupees(s.salePricePaise),
      availability: s.inStock ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      seller: { "@type": "Organization", name: BUSINESS.name },
    },
  };
}

/** Collections page: an ItemList of the real suits (links and names only). */
export function suitListJsonLd(items: { id: string; name: string }[], base: string = publicSiteUrl()): Json {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((s, i) => ({ "@type": "ListItem", position: i + 1, url: suitPublicUrl(s.id, base), name: s.name })),
  };
}
