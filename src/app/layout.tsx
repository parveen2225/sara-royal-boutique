import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import 'bootstrap/dist/css/bootstrap.min.css';
import "./globals.scss";
import { ThemeProvider } from "@/components/theme/ThemeProvider";
import Script from "next/script";
import { getThemeInitScript } from "@/lib/theme/themeInit";
import Loader from "@/components/common/ui/loader/Loader";
import ConditionalLayout from "@/components/common/layout/ConditionalLayout";
import { publicSiteUrl } from "@/lib/siteUrl";
import { loadBusinessPhone } from "@/lib/businessPhoneServer";
import BusinessPhoneProvider from "@/components/common/BusinessPhoneProvider";
import { DEFAULT_OG_IMAGE_PATH, OG_BASE } from "@/lib/seo";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const plusJakartaDisplay = Plus_Jakarta_Sans({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const SITE_URL = publicSiteUrl();
const SITE_TITLE = "Sara Royal Boutique — Unstitched Suits & Ladies Stitching in Kharar";
const SITE_DESCRIPTION =
  "Unstitched ladies suit fabrics, custom ladies suit stitching and sewing classes at Sara Royal Boutique, Kharar, Punjab. Order on WhatsApp.";

// Site-wide defaults. Each page overrides what it knows better (a suit sets its own title, photo and canonical).
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  keywords: ["unstitched suits", "ladies suit stitching", "custom stitching", "boutique in Kharar", "Sara Royal Boutique"],
  // every page is its own canonical address (query strings dropped) unless it sets another
  alternates: { canonical: "./" },
  openGraph: OG_BASE,
  twitter: { card: "summary_large_image", images: [DEFAULT_OG_IMAGE_PATH] }, // title and description follow each page's own
};

// The business number comes from Admin Settings (see loadBusinessPhone), so statically built pages are rebuilt at most once a minute
// and an admin change reaches /contact, /classes, /design-studio, … without a redeploy. A page's own shorter/longer value still wins.
export const revalidate = 60;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // The common business number from Admin Settings (cached a minute; default +91 99888 54440), shared with every link below.
  const businessPhone = await loadBusinessPhone();
  return (
    <html
      lang="en"
      className={`theme-dark ${plusJakartaSans.variable} ${plusJakartaDisplay.variable}`}
      data-scroll-behavior="smooth"
      suppressHydrationWarning
    >
      <head>
        {/* Product, gallery and hero photos load straight from Cloudinary's CDN: open that connection early. */}
        <link rel="preconnect" href="https://res.cloudinary.com" />
        <Script
          id="theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: getThemeInitScript() }}
        />
      </head>
      <body suppressHydrationWarning>
        <ThemeProvider>
          <BusinessPhoneProvider phone={businessPhone}>
            <Loader />
            <ConditionalLayout>
              {children}
            </ConditionalLayout>
          </BusinessPhoneProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
