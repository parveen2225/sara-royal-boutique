import { Suspense } from "react";
import type { Metadata } from "next";
import SuitCollectionsPage from "@/pages/SuitCollectionsPage/SuitCollectionsPage";
import JsonLd from "@/components/seo/JsonLd";
import { loadSuitList } from "@/lib/publicCatalog";
import { OG_BASE, breadcrumbJsonLd, suitListJsonLd } from "@/lib/seo";
import { publicSiteUrl } from "@/lib/siteUrl";

export const metadata: Metadata = {
  title: "Unstitched Ladies Suits Collection — Sara Royal Boutique",
  description:
    "Shop unstitched ladies suit fabrics from Sara Royal Boutique, Kharar, with several designs for each suit. Order on WhatsApp and get it stitched to your measurements. Delivered all over India.",
  alternates: { canonical: "/collections" }, // filters, search and pages (?q= ?category= ?page=) all point back to this one address
  openGraph: { ...OG_BASE, url: "/collections" },
};

// The page is drawn in the browser, so the server HTML would otherwise be an empty <main> with the footer right under the header,
// and the footer would jump out of view when the products arrive. The full-height placeholder keeps the footer below the fold.
// The structured data lists the real newest suits (names and links), read from the database on the server.
export const revalidate = 300;

export default async function Collections() {
  const base = publicSiteUrl();
  const suits = await loadSuitList({ limit: 12 });
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", url: `${base}/` }, { name: "Collections", url: `${base}/collections` }])} />
      {suits && suits.length > 0 && <JsonLd data={suitListJsonLd(suits, base)} />}
      <Suspense fallback={<div className="boutique_page shop_page shop_page_pending" aria-busy="true" />}>
        <SuitCollectionsPage />
      </Suspense>
    </>
  );
}
