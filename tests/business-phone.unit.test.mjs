import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DEFAULT_BUSINESS_PHONE, addressLines, formatPhoneDisplay, fullAddress, telHref } from "../src/lib/business.ts";
import { getBusinessPhone, setBusinessPhone, resetBusinessPhoneForTests } from "../src/lib/businessPhone.ts";
import { getWhatsAppUrl } from "../src/utils/whatsapp.ts";
import { classesWhatsAppUrl } from "../src/data/classesContent.ts";

test("the common business number: +91 99888 54440 in every format", () => {
  assert.equal(DEFAULT_BUSINESS_PHONE, "919988854440");
  assert.equal(formatPhoneDisplay("919988854440"), "+91 99888 54440");
  assert.equal(telHref("919988854440"), "tel:+919988854440");
  assert.equal(telHref("919999999999"), null, "a placeholder is never a call link");
});

test("Admin Settings value wins; unusable values never replace a good number; links follow, messages are kept", () => {
  resetBusinessPhoneForTests();
  assert.equal(getBusinessPhone(), "919988854440");
  assert.equal(setBusinessPhone("919876501234"), "919876501234");
  assert.match(getWhatsAppUrl("Hello there"), /^https:\/\/wa\.me\/919876501234\?text=Hello%20there$/);
  assert.equal(setBusinessPhone("919999999999"), "919876501234", "placeholder ignored");
  assert.equal(setBusinessPhone(""), "919876501234");
  assert.equal(setBusinessPhone("9988854440"), "919876501234", "a bare 10-digit number has no country code: ignored");
  assert.equal(getWhatsAppUrl(), `https://wa.me/919876501234?text=${encodeURIComponent("Hi, I want to order this design from Sara Royal Boutique")}`);
  const classes = classesWhatsAppUrl();
  assert.match(classes, /^https:\/\/wa\.me\/919876501234\?text=/);
  assert.equal(decodeURIComponent(classes.split("?text=")[1]), "Hello! I'm interested in joining the Sewing Classes at Sara Royal Boutique. Please share more details.");
  resetBusinessPhoneForTests();
  assert.match(classesWhatsAppUrl(), /^https:\/\/wa\.me\/919988854440\?text=/);
});

test("the old number appears nowhere in the website source (Udyam's own mobile is separate and untouched)", () => {
  const hits = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(tsx?|scss|json|mjs|md)$/.test(e.name)) { const t = fs.readFileSync(p, "utf8"); if (/97793[\s-]?79004|9779379004/.test(t)) hits.push(p); } } };
  walk("src"); walk("public");
  assert.deepEqual(hits.filter((h) => !h.endsWith("favicon.svg")), []);
  assert.match(fs.readFileSync("src/pages/AboutPage/AboutPage.tsx", "utf8"), /9023950002/, "the Udyam registered mobile is left as registered");
});

test("business number is read at render time: no module-level constant/array/object calls getWhatsAppUrl/getBusinessPhone", async () => {
  const { readdirSync, readFileSync, statSync } = await import("node:fs");
  const { join } = await import("node:path");
  const files = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else if (/\.(ts|tsx)$/.test(n)) files.push(p); } };
  walk("src");
  const offenders = [];
  for (const f of files) {
    if (/src\/(utils\/whatsapp|lib\/businessPhone)/.test(f)) continue;
    const lines = readFileSync(f, "utf8").split("\n");
    let top = null; // the module-level declaration we are inside, when its value is not a function
    lines.forEach((line, i) => {
      if (/^\S/.test(line) && !/^[}\])]/.test(line)) {
        top = /^(export )?(const|let|var) \w+(: [^=]+)? = (\[|\{|[^(=]*\bget(WhatsAppUrl|BusinessPhone)\()/.test(line) ? { line: i + 1 } : null;
      }
      if (top && /\bget(WhatsAppUrl|BusinessPhone)\(/.test(line) && !/=>\s*$|=> *get/.test(lines[top.line - 1])) offenders.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, []);
});

test("one standard business address; no rating on Contact; Udyam record and registered mobile untouched", () => {
  const read = (f) => fs.readFileSync(f, "utf8");
  const std = "H No. 270, Mata Gujri Avenue, Near S.K.R.M. College, Kharar, S.A.S. Nagar (Mohali), Punjab – 140301, India";
  assert.equal(fullAddress(), std);
  assert.deepEqual(addressLines(), ["H No. 270, Mata Gujri Avenue, Near S.K.R.M. College,", "Kharar, S.A.S. Nagar (Mohali), Punjab – 140301, India"]);
  assert.match(read("../sara-royal-boutique-Native/src/lib/businessContact.ts").replace(/'/g, '"').replace(/,\s*\n\s*/g, ", ").replace(/\[\s*/, "["), /H No\. 270, Mata Gujri Avenue, Near S\.K\.R\.M\. College,.*Kharar, S\.A\.S\. Nagar \(Mohali\), Punjab – 140301, India/s, "the app uses the same wording");
  // no other hand-typed address wording in the pages (the About page's Udyam block is the certificate's record)
  for (const f of ["src/pages/ContactPage/ContactPage.tsx", "src/pages/ClassesPage/ClassesPage.tsx", "src/components/boutique/HomePageSections/HiringSection/HiringSection.tsx", "src/components/common/footer/Footer.tsx", "src/components/trust/TrustSection.tsx"]) {
    assert.doesNotMatch(read(f), /Mata Gujri|S\.K\.R\.M|Collage/, `${f} takes the address from lib/business.ts`);
  }
  const contact = read("src/pages/ContactPage/ContactPage.tsx");
  assert.doesNotMatch(contact, /★|contact_rating|rating_stars|5\.0/, "no unverified rating on Contact");
  assert.doesNotMatch(read("src/pages/ContactPage/ContactPage.scss"), /contact_rating|rating_stars/);
  assert.doesNotMatch(read("../sara-royal-boutique-Native/src/app/contact.tsx"), /Stars|5\.0/, "nor in the app's Contact screen");
  const about = read("src/pages/AboutPage/AboutPage.tsx");
  assert.match(about, /UDYAM-PB-20-0120288/); assert.match(about, /9023950002/); assert.match(about, /#270, Mata Gujri Avenue, Kharar,/, "registered address record as printed");
});
