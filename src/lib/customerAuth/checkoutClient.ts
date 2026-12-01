"use client";

// Browser side of the logged-in WhatsApp checkout. Loaded on demand by useWhatsAppCheckout (after the page has rendered),
// so Firebase is never part of the initial page bundle.
import { onIdTokenChanged } from "firebase/auth";
import { getCustomerAuth } from "./firebaseClient";

export type Session = "guest" | "unverified" | "ready";

/** Calls `cb` with the session now and whenever it changes. Returns the unsubscribe function. */
export function subscribeSession(cb: (s: Session) => void): () => void {
  return onIdTokenChanged(getCustomerAuth(), (u) => cb(!u ? "guest" : u.emailVerified ? "ready" : "unverified"));
}

export type CheckoutLine = { id: string; variantId?: string; quantity: number };
export type CheckoutIssue = { id: string; variantId?: string; issue?: string; ok: boolean };
export type CheckoutOrder = { reference: string; status: string; statusLabel: string; subtotalPaise: number; itemCount: number };
export type CheckoutResult =
  | { ok: true; order: CheckoutOrder; whatsappUrl: string | null; duplicate: boolean }
  | { ok: false; status: number; message: string; issues?: CheckoutIssue[]; code?: string };

/** Creates (or returns the existing) order inquiry on the server. Prices and stock are decided there, never here. */
export async function createCheckout(lines: CheckoutLine[], idempotencyKey: string): Promise<CheckoutResult> {
  const user = getCustomerAuth().currentUser;
  if (!user) return { ok: false, status: 401, message: "Please log in to continue." };
  const token = await user.getIdToken();
  const res = await fetch("/api/customer/orders", {
    method: "POST", credentials: "omit", cache: "no-store",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ items: lines, idempotencyKey, source: "website" }),
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) return { ok: false, status: res.status, message: body?.message ?? "We could not start your checkout. Please try again.", issues: body?.data?.items, code: body?.data?.code };
  return { ok: true, order: body.data.order, whatsappUrl: body.data.whatsappUrl ?? null, duplicate: Boolean(body.data.duplicate) };
}
