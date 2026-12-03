"use client";

import type { ReactNode } from "react";
import { setBusinessPhone } from "@/lib/businessPhone";

/**
 * Hands the business number the server read from Admin Settings to the browser-side code (server rendering and hydration), before
 * any page renders. Writes a plain module value (idempotent), so every component that builds a WhatsApp / call link sees it.
 */
export default function BusinessPhoneProvider({ phone, children }: { phone: string; children: ReactNode }) {
  setBusinessPhone(phone);
  return <>{children}</>;
}
