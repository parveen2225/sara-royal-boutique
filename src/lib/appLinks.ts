// Android App Links / iOS Universal Links: lets https://sararoyalboutique.com/suits/<id>?v=<design> open the mobile app
// (product + design) when it is installed; everything else, and every link when the app is not installed, stays on the website.
//
// The app's identity comes from environment variables (none of these are secrets):
//   ANDROID_APP_PACKAGE                default com.sararoyalboutique.app
//   ANDROID_APP_SHA256_FINGERPRINTS    comma-separated SHA-256 signing-certificate fingerprints ("AB:CD:…", 32 bytes):
//                                      the EAS release key (eas credentials) and, if the app is on Google Play, the Play
//                                      App Signing key (Play Console > App integrity)
//   IOS_APP_IDS                        comma-separated "<TeamID>.<bundle id>", e.g. ABCDE12345.com.sararoyalboutique.app
// With nothing configured both files are valid but empty, so links simply keep opening the website.

export const APP_LINK_PATHS = ["/suits/*"] as const;
const FINGERPRINT = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;
const IOS_APP_ID = /^[A-Z0-9]{10}\.[A-Za-z0-9.-]+$/;

const list = (raw: string | undefined) => (raw ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function androidFingerprints(raw = process.env.ANDROID_APP_SHA256_FINGERPRINTS): string[] {
  return [...new Set(list(raw).map((f) => f.toUpperCase()).filter((f) => FINGERPRINT.test(f)))];
}

export function iosAppIds(raw = process.env.IOS_APP_IDS): string[] {
  return [...new Set(list(raw).filter((id) => IOS_APP_ID.test(id)))];
}

/** /.well-known/assetlinks.json (Digital Asset Links). */
export function assetLinks(pkg = process.env.ANDROID_APP_PACKAGE?.trim() || "com.sararoyalboutique.app", fingerprints = androidFingerprints()) {
  if (!fingerprints.length || !/^[a-z][\w]*(\.[a-z][\w]*)+$/i.test(pkg)) return [];
  return [{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: fingerprints } }];
}

/** /.well-known/apple-app-site-association (Universal Links; only product pages open the app). */
export function appleAppSiteAssociation(appIds = iosAppIds()) {
  return {
    applinks: {
      details: appIds.length
        ? [{ appIDs: appIds, components: APP_LINK_PATHS.map((path) => ({ "/": path, comment: "Unstitched suit pages (?v= selects the design)" })) }]
        : [],
    },
  };
}

export const WELL_KNOWN_HEADERS = { "Content-Type": "application/json", "Cache-Control": "public, max-age=3600" } as const;
