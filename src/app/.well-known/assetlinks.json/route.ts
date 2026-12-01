import { assetLinks, WELL_KNOWN_HEADERS } from "@/lib/appLinks";

// Android App Links verification file (see src/lib/appLinks.ts). Read at request time so a changed fingerprint applies on restart.
export const dynamic = "force-dynamic";

export function GET() {
  return new Response(JSON.stringify(assetLinks()), { headers: WELL_KNOWN_HEADERS });
}
