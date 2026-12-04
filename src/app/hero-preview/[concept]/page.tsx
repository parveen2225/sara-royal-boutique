import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import ConceptMidnight from "@/components/boutique/HeroConcepts/ConceptMidnight";
import ConceptIvory from "@/components/boutique/HeroConcepts/ConceptIvory";
import ConceptLookbook from "@/components/boutique/HeroConcepts/ConceptLookbook";

// TEMPORARY review route for the three home-hero concepts. Delete this folder (and src/components/boutique/HeroConcepts) once one is chosen.
export const metadata: Metadata = { title: "Hero concept preview", robots: { index: false, follow: false } };
export const dynamicParams = false;
export const generateStaticParams = () => ["1", "2", "3"].map((concept) => ({ concept }));

const CONCEPTS: Record<string, { name: string; node: React.ReactNode }> = {
  "1": { name: "Midnight Cinema", node: <ConceptMidnight /> },
  "2": { name: "Ivory Maison", node: <ConceptIvory /> },
  "3": { name: "Couture Lookbook", node: <ConceptLookbook /> },
};

export default async function HeroPreview({ params }: { params: Promise<{ concept: string }> }) {
  const { concept } = await params;
  const c = CONCEPTS[concept];
  if (!c) notFound();
  return (
    <div className="boutique_page">
      {c.node}
      <nav aria-label="Hero concepts" style={{ display: "flex", gap: "1.5rem", justifyContent: "center", padding: "1.5rem", flexWrap: "wrap" }}>
        {Object.entries(CONCEPTS).map(([id, x]) => (
          <Link key={id} href={`/hero-preview/${id}`} style={{ color: "var(--boutique-gold-text)", fontWeight: id === concept ? 700 : 400 }}>{id} · {x.name}</Link>
        ))}
      </nav>
    </div>
  );
}
