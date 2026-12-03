import type { NextConfig } from "next";

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  // Lets a second, isolated dev/test server use its own build directory (NEXT_DIST_DIR=.next-ui) next to the main one.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // The standalone Gallery page was retired: its visitors (and old links, bookmarks and search results) land on the Design Studio.
  // The Gallery data, its API and the Admin Gallery screen are kept for future use.
  async redirects() {
    return [{ source: "/gallery", destination: "/design-studio", permanent: true }];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Admin screens and the JSON API are never search results (robots.txt disallows them too; this also covers links from elsewhere).
      { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
  // pdfkit reads its font files from disk and exceljs is large: keep both out of the server bundle.
  serverExternalPackages: ["pdfkit", "exceljs"],
  // The invoice PDF embeds Noto fonts read from disk at runtime: make sure serverless bundles include them.
  outputFileTracingIncludes: { "/api/admin/orders/[id]/invoice": ["./assets/fonts/**/*"] },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "images.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "plus.unsplash.com",
      },
      {
        protocol: "https",
        hostname: "res.cloudinary.com",
      },
      {
        protocol: "https",
        hostname: "ui-avatars.com",
      },
      {
        protocol: "https",
        hostname: "lh3.googleusercontent.com",
      },
    ],
  },
};

export default nextConfig;
