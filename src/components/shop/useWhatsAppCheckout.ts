"use client";

// Logged-in WhatsApp checkout, shared by the Cart and the suit page ("Buy on WhatsApp").
//  1. Not logged in (or email not verified): the existing customer Login modal opens. After login the customer comes
//     back to `resumePath` and the page resumes the checkout (see `resumeReady`).
//  2. Logged in: the server re-checks prices / stock, records an order inquiry ("Awaiting Confirmation") and returns the
//     prefilled WhatsApp link with the order reference. WhatsApp opens in a new tab; nothing is confirmed, paid or
//     deducted, and the cart is not cleared.
// Firebase is loaded after the page has rendered (dynamic import), never in the initial bundle.
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuthLauncher } from "@/components/account/AuthLauncher";
import { isCustomerAuthConfigured } from "@/lib/customerAuth/publicConfig";
import type { CheckoutLine, CheckoutResult, Session } from "@/lib/customerAuth/checkoutClient";

type State = Session | "loading" | "off";
const KEYS = "sr_checkout_keys"; // sessionStorage: cart signature -> checkout key (same cart = same order inquiry)

/** Stable per cart content, so repeated clicks / a reload never create a second order for the same cart. */
export function checkoutKeyFor(lines: CheckoutLine[]): string {
  const sig = lines.map((l) => `${l.id}:${l.variantId ?? ""}:${l.quantity}`).sort().join("|");
  let map: Record<string, string> = {};
  try { map = JSON.parse(sessionStorage.getItem(KEYS) || "{}"); } catch { /* storage blocked */ }
  if (!map[sig]) {
    map[sig] = (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^A-Za-z0-9_-]/g, "");
    try { sessionStorage.setItem(KEYS, JSON.stringify(Object.fromEntries(Object.entries(map).slice(-20)))); } catch { /* storage blocked */ }
  }
  return map[sig];
}

function forgetCheckoutKey(lines: CheckoutLine[]) {
  const sig = lines.map((l) => `${l.id}:${l.variantId ?? ""}:${l.quantity}`).sort().join("|");
  try { const map = JSON.parse(sessionStorage.getItem(KEYS) || "{}"); delete map[sig]; sessionStorage.setItem(KEYS, JSON.stringify(map)); } catch { /* storage blocked */ }
}

export function useWhatsAppCheckout() {
  const { openAuth } = useAuthLauncher();
  const [session, setSession] = useState<State>(() => (isCustomerAuthConfigured() ? "loading" : "off"));
  const mod = useRef<typeof import("@/lib/customerAuth/checkoutClient") | null>(null);
  const ready = useRef<Promise<void> | null>(null);
  const unsub = useRef<(() => void) | undefined>(undefined);

  /** Loads the checkout module (and Firebase) once and starts following the session. Safe to call from a click too. */
  const load = useCallback(() => {
    if (!ready.current) {
      ready.current = import("@/lib/customerAuth/checkoutClient").then((m) => new Promise<void>((resolve) => {
        mod.current = m;
        unsub.current = m.subscribeSession((s) => { setSession(s); resolve(); });
      }));
    }
    return ready.current;
  }, []);

  useEffect(() => {
    if (!isCustomerAuthConfigured()) return;
    void load();
    return () => { unsub.current?.(); unsub.current = undefined; ready.current = null; };
  }, [load]);

  /** Create the order inquiry for `lines` (server-checked). Never opens anything by itself. */
  const prepare = useCallback(async (lines: CheckoutLine[]): Promise<CheckoutResult> => {
    await load();
    if (!mod.current) return { ok: false, status: 503, message: "Customer accounts are not available right now." };
    const first = await mod.current.createCheckout(lines, checkoutKeyFor(lines));
    if (first.ok || first.code !== "checkout_used") return first;
    forgetCheckoutKey(lines); // that checkout was confirmed / cancelled meanwhile: start a new one
    return mod.current.createCheckout(lines, checkoutKeyFor(lines));
  }, [load]);

  /**
   * Click on "WhatsApp Checkout" / "Buy on WhatsApp". Returns null when the login modal was opened instead.
   * A blank tab is opened inside the click (popup blockers allow that) and pointed at WhatsApp once the order is recorded.
   */
  const start = useCallback(async (lines: CheckoutLine[], resumePath: string): Promise<CheckoutResult | null> => {
    if (session === "off") return { ok: false, status: 503, message: "Customer accounts are not available right now, so online checkout is paused. Please try again later." };
    if (session === "guest" || session === "unverified") { openAuth("login", { next: resumePath }); return null; }
    const tab = session === "ready" ? window.open("", "_blank") : null;
    if (session === "loading") {
      await load();
      const s = await new Promise<Session>((resolve) => { const un = mod.current!.subscribeSession((x) => { resolve(x); queueMicrotask(() => un()); }); });
      if (s !== "ready") { openAuth("login", { next: resumePath }); return null; }
    }
    const result = await prepare(lines).catch((): CheckoutResult => ({ ok: false, status: 0, message: "We could not reach the boutique. Please check your connection and try again." }));
    if (result.ok && result.whatsappUrl) {
      // No tab (popup blocked, or the account was still loading at the click): the page shows "Continue to WhatsApp".
      if (tab) { tab.opener = null; tab.location.href = result.whatsappUrl; }
    } else tab?.close();
    if (!result.ok && result.status === 401) openAuth("login", { next: resumePath });
    return result;
  }, [session, openAuth, prepare, load]);

  return { session, start, prepare, resumeReady: session === "ready" };
}
