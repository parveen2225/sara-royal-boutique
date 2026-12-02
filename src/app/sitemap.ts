import type { MetadataRoute } from "next";
import { DESIGN_STUDIO_CATALOG } from "@/data/designStudioCatalog";
import { loadSitemapSuits } from "@/lib/publicCatalog";
import { publicSiteUrl, suitPublicUrl } from "@/lib/siteUrl";

const BASE_URL = publicSiteUrl();

// Hourly: a suit published or unpublished in Admin reaches the sitemap within the hour.
export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticRoutes = [
    { url: BASE_URL, changeFrequency: "weekly" as const, priority: 1 },
    {
      url: `${BASE_URL}/design-studio`,
     
      changeFrequency: "weekly" as const,
      priority: 0.9,
    },
    {
      url: `${BASE_URL}/gallery`,
     
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/collections`,
     
      changeFrequency: "weekly" as const,
      priority: 0.8,
    },
    {
      url: `${BASE_URL}/stitching`,
     
      changeFrequency: "weekly" as const,
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/services`,
     
      changeFrequency: "monthly" as const,
      priority: 0.7,
    },
    {
      url: `${BASE_URL}/classes`,
     
      changeFrequency: "monthly" as const,
      priority: 0.7,
    },
    { url: `${BASE_URL}/about`, changeFrequency: "monthly" as const, priority: 0.6 },
    { url: `${BASE_URL}/contact`, changeFrequency: "yearly" as const, priority: 0.6 },
    { url: `${BASE_URL}/ladies-tailor-kharar`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${BASE_URL}/suit-stitching-kharar`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${BASE_URL}/designer-suits-kharar`, changeFrequency: "monthly" as const, priority: 0.8 },
    { url: `${BASE_URL}/boutique-classes-punjab`, changeFrequency: "monthly" as const, priority: 0.7 },
  ];

  const designStudioRoutes = DESIGN_STUDIO_CATALOG.flatMap((cat) => [
    {
      url: `${BASE_URL}/design-studio/${cat.slug}`,
     
      changeFrequency: "weekly" as const,
      priority: 0.85,
    },
    ...cat.subcategories.map((sub) => ({
      url: `${BASE_URL}/design-studio/${cat.slug}/${sub.slug}`,
     
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ]);

  // Every published suit, straight from the database (draft and archived suits never appear). No database: the static pages only.
  const suits = (await loadSitemapSuits()) ?? [];
  const suitRoutes = suits.map((s) => ({
    url: suitPublicUrl(s.id, BASE_URL),
    ...(s.updatedAt ? { lastModified: s.updatedAt } : {}),
    changeFrequency: "weekly" as const,
    priority: 0.7,
  }));

  return [...staticRoutes, ...suitRoutes, ...designStudioRoutes];
}
