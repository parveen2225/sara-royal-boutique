"use client";

import { apiJson } from "@/lib/api/client";
import type { CustomerOrderStatus } from "@/lib/orderInquiryStatus";

// Admin client for online orders (customer WhatsApp checkouts), see /api/admin/order-inquiries.
export type OnlineOrderLine = { suitId: string; variantId: string | null; name: string; sku: string; suitSku: string; image: string; unitPricePaise: number; quantity: number; lineTotalPaise: number };
export type OnlineOrder = {
  id: string; reference: string; status: CustomerOrderStatus; statusLabel: string; inquiryStatus: "awaiting_confirmation" | "confirmed" | "cancelled";
  customer: { name: string; email: string }; items: OnlineOrderLine[]; itemCount: number; subtotalPaise: number; source: string;
  order: { id: string; orderId: string; status: string; paymentStatus: string; paymentMethod: string; totalPaise: number } | null;
  cancelReason: string; cancelledAt?: string; statusHistory: { status: string; at: string; by: string; note: string }[];
  createdAt: string; updatedAt: string;
};
export type OnlineOrderDetail = OnlineOrder & { current: { items: { unitPricePaise?: number; maxQuantity?: number; ok: boolean; issue?: string }[]; canCheckout: boolean } | null };
export type OnlineOrderList = { items: OnlineOrder[]; total: number; page: number; limit: number; pages: number };

const qs = (q: object) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v));
  return p.toString();
};

export const onlineOrdersApi = {
  list: async (q: { q?: string; status?: string; page?: number; limit?: number }) => (await apiJson<OnlineOrderList>(`/api/admin/order-inquiries?${qs(q)}`)).data,
  get: async (id: string) => (await apiJson<OnlineOrderDetail>(`/api/admin/order-inquiries/${id}`)).data,
  confirm: async (id: string, body: Record<string, unknown>) => (await apiJson<OnlineOrderDetail>(`/api/admin/order-inquiries/${id}/confirm`, { method: "POST", body: JSON.stringify(body) })).data,
  cancel: async (id: string, reason: string) => (await apiJson<OnlineOrderDetail>(`/api/admin/order-inquiries/${id}/cancel`, { method: "POST", body: JSON.stringify({ reason }) })).data,
};
