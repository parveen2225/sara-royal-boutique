import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { androidFingerprints, appleAppSiteAssociation, assetLinks, iosAppIds } from "../src/lib/appLinks.ts";

const FP = Array.from({ length: 32 }, (_, i) => i.toString(16).padStart(2, "0")).join(":");

test("assetlinks.json: valid statement only with a well-formed fingerprint; empty (website keeps the links) otherwise", () => {
  assert.deepEqual(assetLinks("com.sararoyalboutique.app", []), []);
  assert.deepEqual(androidFingerprints(`${FP}, not-a-fingerprint, ${FP.toLowerCase()}`), [FP.toUpperCase()], "validated, upper-cased, de-duplicated");
  const [s] = assetLinks("com.sararoyalboutique.app", [FP.toUpperCase()]);
  assert.deepEqual(s.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.deepEqual(s.target, { namespace: "android_app", package_name: "com.sararoyalboutique.app", sha256_cert_fingerprints: [FP.toUpperCase()] });
  assert.deepEqual(assetLinks("not a package", [FP.toUpperCase()]), []);
});

test("apple-app-site-association: only /suits/* opens the app; empty without an app ID", () => {
  assert.deepEqual(appleAppSiteAssociation([]), { applinks: { details: [] } });
  assert.deepEqual(iosAppIds("ABCDE12345.com.sararoyalboutique.app, bad id"), ["ABCDE12345.com.sararoyalboutique.app"]);
  const d = appleAppSiteAssociation(["ABCDE12345.com.sararoyalboutique.app"]).applinks.details[0];
  assert.deepEqual(d.appIDs, ["ABCDE12345.com.sararoyalboutique.app"]);
  assert.deepEqual(d.components.map((c) => c["/"]), ["/suits/*"]);
});

test("both files are served from /.well-known as JSON, read at request time", () => {
  for (const p of ["src/app/.well-known/assetlinks.json/route.ts", "src/app/.well-known/apple-app-site-association/route.ts"]) {
    const s = fs.readFileSync(p, "utf8");
    assert.match(s, /export const dynamic = "force-dynamic";/);
    assert.match(s, /WELL_KNOWN_HEADERS/);
  }
});
