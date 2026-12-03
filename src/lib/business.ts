// The boutique's public business details, in ONE place, for the footer, the trust strip and the structured data.
// Every value here is copied from content the boutique already publishes on its own Contact page (address, opening hours,
// Instagram, Google listing); nothing is invented. The phone number is the WhatsApp order number used by every "Order" button.
// If the boutique's details change, change them here and on the Contact page together.

export const BUSINESS = {
  name: "Sara Royal Boutique",
  address: {
    streetAddress: "H No. 270, Mata Gujri Avenue, Near S.K.R.M. College",
    addressLocality: "Kharar, S.A.S. Nagar (Mohali)",
    addressRegion: "Punjab",
    postalCode: "140301",
    addressCountry: "IN",
  },
  // as printed on the Contact page
  hours: [
    { label: "Monday – Saturday", days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"], opens: "09:00", closes: "21:00", text: "9 AM – 9 PM" },
    { label: "Sunday", days: ["Sunday"], opens: "11:00", closes: "19:00", text: "11 AM – 7 PM" },
  ],
  hoursNote: "WhatsApp orders accepted 24/7",
  instagramUrl: "https://www.instagram.com/sararoyalboutique",
  mapsUrl: "https://maps.google.com/?q=Sara+Royal+Boutique,+Mata+Gujri+Ave,+Kharar,+Punjab+140301,+India",
  googleListingUrl: "https://maps.app.goo.gl/tcAPThvx9ABb6VbC9",
} as const;

/**
 * The boutique's common business contact and WhatsApp number (digits with country code). It is the FALLBACK only: the real value is the
 * admin-managed "WhatsApp number" in Admin Settings, served to the website and the mobile app by GET /api/settings/public (see
 * lib/businessPhone.ts). Replaces the former Classes / Hiring / Gallery number everywhere.
 */
export const DEFAULT_BUSINESS_PHONE = "919988854440";

/**
 * The ONE standard public address (owner-approved wording), used by the footer, Contact, Classes, Hiring, the trust strip, the map
 * link text and the structured data. The mobile app keeps the same text in its own copy (src/lib/businessContact.ts).
 * The Udyam block on the About page is the registered record as printed on the certificate and is deliberately not derived from this.
 */
export const addressLines = () => [`${BUSINESS.address.streetAddress},`, `${BUSINESS.address.addressLocality}, ${BUSINESS.address.addressRegion} – ${BUSINESS.address.postalCode}, India`];
export const fullAddress = () => addressLines().join(" ");

/** A real-looking number: digits only, country code first, and not the dev placeholder (99999999999). */
export function usablePhone(digits: string | null | undefined): string | null {
  const d = String(digits ?? "").replace(/\D/g, "");
  if (d.length < 11 || d.length > 15) return null;
  if (/^91(\d)\1{9}$/.test(d)) return null; // 919999999999 etc.: a placeholder, never shown or published
  return d;
}

/** "919988854440" -> "+91 99888 54440" (Indian mobiles); other lengths -> "+<digits>". */
export function formatPhoneDisplay(digits: string | null | undefined): string {
  const d = usablePhone(digits);
  if (!d) return "";
  return d.startsWith("91") && d.length === 12 ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : `+${d}`;
}

/** tel: link for a number in digits ("919988854440" -> "tel:+919988854440"); null when the number is not usable. */
export function telHref(digits: string | null | undefined): string | null {
  const d = usablePhone(digits);
  return d ? `tel:+${d}` : null;
}
