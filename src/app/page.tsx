import type { Metadata } from "next";
import HomePage from "@/pages/HomePage/HomePage";
import JsonLd from "@/components/seo/JsonLd";
import { loadActiveHeroBanner, loadSuitList } from "@/lib/publicCatalog";
import { OG_BASE, localBusinessJsonLd } from "@/lib/seo";
import { splitRails, RAIL_NEW_COUNT } from "@/lib/suitDisplay";
import { loadBusinessPhone } from "@/lib/businessPhoneServer";

// The hero banner and the two suit rows are read on the server and the page is rebuilt at most once a minute, so the first HTML
// already holds them (nothing waits for the browser to ask the API). A price, stock or banner change in Admin shows within a
// minute; the cart and checkout always re-check stock on the server, so a slightly older card can never sell something sold out.
export const revalidate = 60;

export const metadata: Metadata = {
  title: "Sara Royal Boutique — Unstitched Suits & Ladies Stitching in Kharar",
  description:
    "Shop unstitched ladies suit fabrics and get them stitched to your measurements at Sara Royal Boutique, Kharar, Punjab. Custom stitching, sewing classes, delivery across India. Order on WhatsApp.",
  alternates: { canonical: "/" },
  openGraph: { ...OG_BASE, url: "/" },
};

export default async function Home() {
  const [hero, newest, featured] = await Promise.all([loadActiveHeroBanner(), loadSuitList({ limit: RAIL_NEW_COUNT }), loadSuitList({ limit: 12, featured: true })]);
  // undefined (database not reachable here) = the page loads them in the browser as before
  const rails = newest && featured ? splitRails(newest, featured) : undefined;
  return (
    <>
      <JsonLd data={localBusinessJsonLd(await loadBusinessPhone())} />
      <HomePage initialHero={hero ?? undefined} initialRails={rails} />
    </>
  );
}
