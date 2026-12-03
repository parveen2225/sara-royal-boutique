// Server-only: the configured business number, read from Admin Settings (cached for a minute so pages never wait on it twice).
import { getOrderWhatsAppNumber } from "@/lib/settings";
import { DEFAULT_BUSINESS_PHONE, usablePhone } from "@/lib/business";
import { setBusinessPhone } from "@/lib/businessPhone";

const TTL_MS = 60_000;
const DB_WAIT_MS = 4000;
let cache: { at: number; value: string } | null = null;

/** Admin setting -> legacy env -> DEFAULT_BUSINESS_PHONE. Never throws and never hangs a page; also seeds the server-side store. */
export async function loadBusinessPhone(): Promise<string> {
  if (!cache || Date.now() - cache.at > TTL_MS) {
    let value = DEFAULT_BUSINESS_PHONE;
    try {
      const configured = await Promise.race([getOrderWhatsAppNumber(), new Promise<null>((r) => setTimeout(() => r(null), DB_WAIT_MS))]);
      value = usablePhone(configured) ?? DEFAULT_BUSINESS_PHONE;
    } catch {
      /* keep the default */
    }
    cache = { at: Date.now(), value };
  }
  return setBusinessPhone(cache.value);
}
