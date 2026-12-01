import { appleAppSiteAssociation, WELL_KNOWN_HEADERS } from "@/lib/appLinks";

// iOS Universal Links file (see src/lib/appLinks.ts). Served as JSON, without a file extension or redirect, as Apple requires.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(JSON.stringify(appleAppSiteAssociation()), { headers: WELL_KNOWN_HEADERS });
}
