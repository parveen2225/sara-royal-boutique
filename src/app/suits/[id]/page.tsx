import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SuitDetailPage from "@/pages/SuitDetailPage/SuitDetailPage";
import JsonLd from "@/components/seo/JsonLd";
import { buildSuitMetadata, loadSuitForMetadata } from "@/lib/suitMetadata";
import { loadSuitDetail } from "@/lib/publicCatalog";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/seo";
import { publicSiteUrl, suitPublicUrl } from "@/lib/siteUrl";

type PageProps = { params: Promise<{ id: string }>; searchParams: Promise<{ v?: string | string[] }> };

// Per-product title, description and Open Graph image so shared links (e.g. on WhatsApp) preview the real suit.
export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  return buildSuitMetadata(await loadSuitForMetadata(id));
}

// The suit is read from the database on the server, so the HTML Google and WhatsApp fetch already holds the real name, price,
// stock, photos and structured data (Product + breadcrumbs). The page then runs in the browser exactly as before.
// If the database cannot be read here the page falls back to loading the suit in the browser.
export default async function SuitPage({ params, searchParams }: PageProps) {
  const { id } = await params;
  const { v } = await searchParams;
  const design = Array.isArray(v) ? v[0] ?? null : v ?? null; // ?v=<design id>: the design a link points at, known on the server so the first paint matches
  const found = await loadSuitDetail(id);
  if (found?.status === "notfound") notFound(); // a real 404 for unknown, draft and archived suits
  const suit = found?.status === "ok" ? found.suit : undefined;
  const base = publicSiteUrl();
  return (
    <>
      {suit && (
        <>
          <JsonLd data={productJsonLd(suit, base)} />
          <JsonLd data={breadcrumbJsonLd([{ name: "Home", url: `${base}/` }, { name: "Collections", url: `${base}/collections` }, { name: suit.name, url: suitPublicUrl(suit.id, base) }])} />
        </>
      )}
      <SuitDetailPage id={id} initialSuit={suit} initialDesign={suit ? design : undefined} />
    </>
  );
}
