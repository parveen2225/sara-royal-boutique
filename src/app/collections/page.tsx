import { Suspense } from "react";
import type { Metadata } from "next";
import SuitCollectionsPage from "@/pages/SuitCollectionsPage/SuitCollectionsPage";
import JsonLd from "@/components/seo/JsonLd";
import { loadCollectionsSeed } from "@/lib/publicCatalog";
import { OG_BASE, breadcrumbJsonLd, suitListJsonLd } from "@/lib/seo";
import { publicSiteUrl } from "@/lib/siteUrl";

export const metadata: Metadata = {
  title: "Unstitched Ladies Suits Collection — Sara Royal Boutique",
  description:
    "Shop unstitched ladies suit fabrics from Sara Royal Boutique, Kharar, with several designs for each suit. Order on WhatsApp and get it stitched to your measurements. Delivered all over India.",
  alternates: { canonical: "/collections" }, // filters, search and pages (?q= ?category= ?page=) all point back to this one address
  openGraph: { ...OG_BASE, url: "/collections" },
};

// The DEFAULT view (page 1, newest first, no search or category) is drawn on the server, so the heading, the suits, their prices,
// thumbnails, designs and stock are in the first HTML. The data is shared for a minute (see loadCollectionsSeed). Any other URL
// (?q ?category ?sort ?page) is drawn in the browser exactly as before; the full-height placeholder keeps its footer below the fold.
// Reading searchParams makes this route render per request; the expensive part (the database read) stays cached.
const isDefaultView = (sp: Record<string, string | string[] | undefined>) => {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const page = Number(one(sp.page) || 1);
  return !one(sp.q).trim() && !one(sp.category) && (one(sp.sort) === "" || one(sp.sort) === "newest") && (one(sp.page) === "" || page === 1) && !one(sp.featured) && !one(sp.limit);
};

export default async function Collections({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const base = publicSiteUrl();
  const seed = await loadCollectionsSeed();
  const suits = seed?.list.items ?? null;
  const initial = seed && isDefaultView(await searchParams) ? seed : undefined;
  return (
    <>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", url: `${base}/` }, { name: "Collections", url: `${base}/collections` }])} />
      {suits && suits.length > 0 && <JsonLd data={suitListJsonLd(suits, base)} />}
      <Suspense fallback={<div className="boutique_page shop_page shop_page_pending" aria-busy="true" />}>
        <SuitCollectionsPage initial={initial} />
      </Suspense>
    </>
  );
}
