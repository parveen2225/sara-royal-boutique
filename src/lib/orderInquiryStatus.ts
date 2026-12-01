// Customer-facing order status, shared by the website, the admin panel and (as a copy) the mobile app.
// Pure: no database or framework imports.
//
// A WhatsApp checkout creates an order INQUIRY ("Awaiting Confirmation"). Opening WhatsApp proves nothing was sent, so
// nothing is confirmed, paid or deducted from stock at that point. When the boutique confirms it in the Admin panel, a
// real order is created (stock is deducted by the existing order rules) and from then on the customer sees that order's
// status: confirmed -> packed ("Processing") -> shipped -> delivered, or cancelled.

export const CUSTOMER_ORDER_STATUSES = ["awaiting_confirmation", "confirmed", "processing", "shipped", "delivered", "cancelled"] as const;
export type CustomerOrderStatus = (typeof CUSTOMER_ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<CustomerOrderStatus, string> = {
  awaiting_confirmation: "Awaiting Confirmation",
  confirmed: "Confirmed",
  processing: "Processing",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export const ORDER_STATUS_HINTS: Record<CustomerOrderStatus, string> = {
  awaiting_confirmation: "We will confirm availability and shipping with you on WhatsApp.",
  confirmed: "Your order is confirmed.",
  processing: "Your order is being packed.",
  shipped: "Your order is on its way.",
  delivered: "Your order was delivered.",
  cancelled: "This order was cancelled.",
};

/** Inquiry stage (stored on the inquiry) */
export const INQUIRY_STATUSES = ["awaiting_confirmation", "confirmed", "cancelled"] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];

const FROM_ORDER: Record<string, CustomerOrderStatus> = { confirmed: "confirmed", packed: "processing", shipped: "shipped", delivered: "delivered", cancelled: "cancelled" };

/** What the customer sees: the confirmed order's status once there is one, else the inquiry's. */
export function customerOrderStatus(inquiryStatus: string, linkedOrderStatus?: string | null): CustomerOrderStatus {
  if (inquiryStatus === "cancelled") return "cancelled";
  if (linkedOrderStatus && FROM_ORDER[linkedOrderStatus]) return FROM_ORDER[linkedOrderStatus];
  return inquiryStatus === "confirmed" ? "confirmed" : "awaiting_confirmation";
}

export const isCustomerOrderStatus = (v: unknown): v is CustomerOrderStatus => typeof v === "string" && (CUSTOMER_ORDER_STATUSES as readonly string[]).includes(v);

export const SHIPPING_PENDING_TEXT = "Shipping charges are confirmed on WhatsApp";
export const PAYMENT_OPTIONS_TEXT = "Cash on Delivery or Prepaid UPI";

/** Online order reference, e.g. SRW-2026-0007 (W = website / app WhatsApp checkout; admin orders are SRO-…). */
export const formatInquiryRef = (year: number, seq: number) => `SRW-${year}-${String(seq).padStart(4, "0")}`;
export const isInquiryRef = (v: unknown): v is string => typeof v === "string" && /^SRW-\d{4}-\d{4,6}$/.test(v);
