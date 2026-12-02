import type { MetadataRoute } from "next";
import { publicSiteUrl } from "@/lib/siteUrl";

// Everything public is crawlable. Admin, the API, the cart and the customer account screens are not search results.
export default function robots(): MetadataRoute.Robots {
  const base = publicSiteUrl();
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/admin", "/api/", "/cart", "/my-account", "/login", "/signup", "/verify-email", "/forgot-password"] }],
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
