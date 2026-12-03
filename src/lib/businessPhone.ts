// ONE source for the business contact / WhatsApp number on the website.
//
//   Admin Settings -> "WhatsApp number" (database) -> GET /api/settings/public -> website AND mobile app
//   fallback when nothing is configured: DEFAULT_BUSINESS_PHONE (+91 99888 54440)
//
// The root layout reads the setting on the server (cached for a minute), and seeds `setBusinessPhone` on the server and, through
// <BusinessPhoneProvider>, in the browser before any page renders, so every link built with getWhatsAppUrl() / telHref(getBusinessPhone())
// carries the current number and server and browser agree (no flicker). Pure module: safe in server and client code.
import { DEFAULT_BUSINESS_PHONE, usablePhone } from "@/lib/business";
import { normalizeLegacyWhatsAppNumber } from "@/lib/validation";

// Initial value: the legacy env number when valid, else the default.
let current: string = usablePhone(normalizeLegacyWhatsAppNumber(process.env.NEXT_PUBLIC_WHATSAPP_NUMBER)) ?? DEFAULT_BUSINESS_PHONE;

/** The number to use for every business contact link right now (digits with country code). */
export const getBusinessPhone = (): string => current;

/** Takes a number from the settings; ignores anything unusable (a placeholder, a bare 10-digit number...) and keeps the current one. */
export function setBusinessPhone(raw: string | null | undefined): string {
  const digits = usablePhone(raw);
  if (digits) current = digits;
  return current;
}

export const resetBusinessPhoneForTests = () => {
  current = usablePhone(normalizeLegacyWhatsAppNumber(process.env.NEXT_PUBLIC_WHATSAPP_NUMBER)) ?? DEFAULT_BUSINESS_PHONE;
};
