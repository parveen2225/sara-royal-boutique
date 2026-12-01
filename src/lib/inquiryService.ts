import crypto from "node:crypto";
import type { PipelineStage } from "mongoose";
import OrderInquiry from "@/models/OrderInquiry";
import SuitOrder from "@/models/SuitOrder";
import Customer from "@/models/Customer";
import { checkCartLines, type CheckedLine, type WantedLine } from "@/lib/cartValidation";
import { nextSequence } from "@/lib/counters";
import { istYear } from "@/lib/dates";
import { cleanText } from "@/lib/validation";
import { parseOrderInput } from "@/lib/orderInput";
import { createOrder } from "@/lib/orderService";
import { getOrderWhatsAppNumber, getSettingsDoc } from "@/lib/settings";
import { suitPublicUrl } from "@/lib/siteUrl";
import { buildOrderMessage, buildWhatsAppUrl, DEFAULT_BOUTIQUE_NAME, variantPageUrl } from "@/lib/suitWhatsapp";
import {
  CUSTOMER_ORDER_STATUSES, customerOrderStatus, formatInquiryRef, ORDER_STATUS_LABELS, type CustomerOrderStatus,
} from "@/lib/orderInquiryStatus";
import type { AuthUser } from "@/lib/auth/permissions";

// Customer WhatsApp checkout -> order inquiry -> (Admin confirms) -> SuitOrder. See models/OrderInquiry.ts.

export class InquiryError extends Error {
  constructor(public status: number, message: string, public data?: unknown) { super(message); }
}

type Actor = Pick<AuthUser, "id" | "email">;
type Line = { suitId: unknown; variantId?: unknown; suitSku: string; sku: string; name: string; image: string; unitPricePaise: number; quantity: number; lineTotalPaise: number };
export type InquiryDoc = {
  _id: unknown; reference: string; customerUid: string; customerEmail: string; customerName: string; source: string;
  items: Line[]; subtotalPaise: number; shippingStatus: string; status: string; order?: unknown; orderId?: string;
  cancelledAt?: Date; cancelReason?: string; statusHistory?: { status: string; at: Date; by: string; note: string }[];
  createdAt: Date; updatedAt: Date;
};
type LinkedOrder = { _id: unknown; orderId: string; status: string; paymentStatus?: string; paymentMethod?: string; deliveryChargePaise?: number; totalPaise?: number; courier?: { name?: string; trackingNumber?: string; trackingUrl?: string } };

/** A repeated checkout of the same cart by the same customer within this window returns the earlier inquiry. */
export const DEDUPE_WINDOW_MS = 30 * 60 * 1000;

export const cartHashOf = (lines: WantedLine[]) =>
  crypto.createHash("sha256").update(lines.map((l) => `${l.id}:${l.variantId ?? ""}:${l.quantity}`).sort().join("|")).digest("hex");

const toLine = (c: CheckedLine): Line => ({
  suitId: c.id, ...(c.variantId ? { variantId: c.variantId } : {}), suitSku: c.sku ?? "", sku: c.variantCode ?? c.sku ?? "", name: c.name ?? "",
  image: c.image ?? "", unitPricePaise: c.unitPricePaise ?? 0, quantity: c.quantity, lineTotalPaise: c.lineTotalPaise ?? 0,
});

/**
 * Creates the inquiry for a verified customer's WhatsApp checkout. Lines are re-checked against the database (price,
 * stock, published); any problem rejects the whole checkout with 409 and the per-line issues. Never touches stock.
 * Idempotent: the same idempotencyKey, or the same cart within DEDUPE_WINDOW_MS, returns the existing inquiry.
 */
export async function createInquiry(
  customer: { uid: string; email: string; name: string },
  lines: WantedLine[],
  opts: { idempotencyKey?: string; source: "website" | "app" },
): Promise<{ inquiry: InquiryDoc; duplicate: boolean }> {
  if (opts.idempotencyKey) {
    const existing = (await OrderInquiry.findOne({ customerUid: customer.uid, idempotencyKey: opts.idempotencyKey }).lean()) as unknown as InquiryDoc | null;
    if (existing?.status === "awaiting_confirmation") return { inquiry: existing, duplicate: true };
    // the earlier checkout with this key was already confirmed or cancelled: the client starts a new one with a new key
    if (existing) throw new InquiryError(409, "This checkout was already handled. Please try again.", { code: "checkout_used" });
  }
  const check = await checkCartLines(lines);
  if (!check.canCheckout) throw new InquiryError(409, "Some items in your cart are no longer available in that quantity. Please review your cart.", { items: check.items });

  const cartHash = cartHashOf(lines);
  const recent = await OrderInquiry.findOne({ customerUid: customer.uid, cartHash, status: "awaiting_confirmation", createdAt: { $gte: new Date(Date.now() - DEDUPE_WINDOW_MS) } }).sort({ createdAt: -1 }).lean();
  if (recent && (recent as unknown as InquiryDoc).subtotalPaise === check.subtotalPaise) return { inquiry: recent as unknown as InquiryDoc, duplicate: true };

  const profile = await Customer.findOne({ firebaseUid: customer.uid }).select("name").lean() as { name?: string } | null;
  const year = istYear();
  const reference = formatInquiryRef(year, await nextSequence(`order-inquiry-${year}`));
  try {
    const created = await OrderInquiry.create({
      reference, customerUid: customer.uid, customerEmail: customer.email, customerName: cleanText(profile?.name || customer.name, 60),
      source: opts.source, ...(opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : {}), cartHash,
      items: check.items.map(toLine), subtotalPaise: check.subtotalPaise,
      statusHistory: [{ status: "awaiting_confirmation", at: new Date(), by: "customer", note: `WhatsApp checkout (${opts.source})` }],
    });
    return { inquiry: created.toObject() as unknown as InquiryDoc, duplicate: false };
  } catch (error) {
    if ((error as { code?: number })?.code === 11000 && opts.idempotencyKey) { // lost a race with an identical click
      const existing = await OrderInquiry.findOne({ customerUid: customer.uid, idempotencyKey: opts.idempotencyKey }).lean();
      if (existing) return { inquiry: existing as unknown as InquiryDoc, duplicate: true };
    }
    throw error;
  }
}

/** The prefilled WhatsApp chat for an inquiry (null when the boutique has no WhatsApp number configured). */
export async function inquiryWhatsAppUrl(inq: InquiryDoc): Promise<string | null> {
  const number = await getOrderWhatsAppNumber();
  if (!number) return null;
  const boutiqueName = (await getSettingsDoc().catch(() => null))?.boutiqueName || DEFAULT_BOUTIQUE_NAME;
  const text = buildOrderMessage(inq.items.map((l) => ({
    name: l.name, sku: l.suitSku, quantity: l.quantity, unitPricePaise: l.unitPricePaise,
    url: variantPageUrl(suitPublicUrl(String(l.suitId)), l.variantId ? String(l.variantId) : undefined),
    ...(l.variantId ? { variant: l.sku, image: l.image } : {}),
  })), boutiqueName, { reference: inq.reference });
  return buildWhatsAppUrl(number, text);
}

async function linkedOrders(inqs: InquiryDoc[]): Promise<Map<string, LinkedOrder>> {
  const ids = inqs.map((i) => i.order).filter(Boolean);
  if (!ids.length) return new Map();
  const docs = await SuitOrder.find({ _id: { $in: ids } }).select("orderId status paymentStatus paymentMethod deliveryChargePaise totalPaise courier").lean();
  return new Map(docs.map((d) => [String(d._id), d as unknown as LinkedOrder]));
}

/** What a customer may see about their own order. No UID, no admin notes, no staff emails. */
export function serializeForCustomer(inq: InquiryDoc, order?: LinkedOrder | null) {
  const status = customerOrderStatus(inq.status, order?.status);
  const shipped = status === "shipped" || status === "delivered";
  return {
    reference: inq.reference,
    status, statusLabel: ORDER_STATUS_LABELS[status],
    items: inq.items.map((l) => ({ suitId: String(l.suitId), variantId: l.variantId ? String(l.variantId) : null, name: l.name, sku: l.sku, suitSku: l.suitSku, image: l.image, unitPricePaise: l.unitPricePaise, quantity: l.quantity, lineTotalPaise: l.lineTotalPaise })),
    itemCount: inq.items.reduce((n, l) => n + l.quantity, 0),
    subtotalPaise: inq.subtotalPaise,
    shippingStatus: inq.shippingStatus,
    // once the boutique has confirmed: the agreed delivery charge and total
    ...(order && status !== "cancelled" ? { orderId: order.orderId, deliveryChargePaise: order.deliveryChargePaise ?? 0, totalPaise: order.totalPaise ?? inq.subtotalPaise } : {}),
    ...(order && shipped && order.courier?.name ? { courier: { name: order.courier.name, trackingNumber: order.courier.trackingNumber ?? "", trackingUrl: order.courier.trackingUrl ?? "" } } : {}),
    source: inq.source,
    createdAt: inq.createdAt,
    updatedAt: inq.updatedAt,
  };
}
export type CustomerOrder = ReturnType<typeof serializeForCustomer>;

export async function listForCustomer(uid: string, limit = 50) {
  const docs = (await OrderInquiry.find({ customerUid: uid }).sort({ createdAt: -1, _id: -1 }).limit(limit).lean()) as unknown as InquiryDoc[];
  const orders = await linkedOrders(docs);
  return docs.map((d) => serializeForCustomer(d, d.order ? orders.get(String(d.order)) : null));
}

/** One of the customer's own orders. Another customer's reference is indistinguishable from a missing one (404). */
export async function getForCustomer(uid: string, reference: string) {
  const doc = (await OrderInquiry.findOne({ customerUid: uid, reference }).lean()) as unknown as InquiryDoc | null;
  if (!doc) throw new InquiryError(404, "Order not found.");
  const orders = await linkedOrders([doc]);
  return serializeForCustomer(doc, doc.order ? orders.get(String(doc.order)) : null);
}

// ---------------------------------------------------------------- Admin

export function serializeForAdmin(inq: InquiryDoc, order?: LinkedOrder | null) {
  const c = serializeForCustomer(inq, order);
  return {
    ...c, id: String(inq._id), inquiryStatus: inq.status,
    customer: { name: inq.customerName, email: inq.customerEmail },
    order: order ? { id: String(order._id), orderId: order.orderId, status: order.status, paymentStatus: order.paymentStatus ?? "", paymentMethod: order.paymentMethod ?? "", totalPaise: order.totalPaise ?? 0 } : null,
    cancelReason: inq.cancelReason ?? "", cancelledAt: inq.cancelledAt,
    statusHistory: (inq.statusHistory ?? []).map((h) => ({ status: h.status, at: h.at, by: h.by, note: h.note })),
  };
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const STATUS_FROM_ORDER = { $switch: { branches: [
  { case: { $eq: ["$status", "cancelled"] }, then: "cancelled" },
  { case: { $eq: ["$linked.status", "packed"] }, then: "processing" },
  { case: { $in: ["$linked.status", ["confirmed", "shipped", "delivered", "cancelled"]] }, then: "$linked.status" },
  { case: { $eq: ["$status", "confirmed"] }, then: "confirmed" },
], default: "awaiting_confirmation" } };

/** Admin list: search by reference, customer name / email or SKU; filter by the customer-facing status. */
export async function adminList(q: { q?: string; status?: string; page?: number; limit?: number }) {
  const limit = [10, 20, 50].includes(Number(q.limit)) ? Number(q.limit) : 20;
  const page = Math.max(1, Math.floor(Number(q.page) || 1));
  const text = cleanText(q.q, 80);
  if (q.status && !(CUSTOMER_ORDER_STATUSES as readonly string[]).includes(q.status)) throw new InquiryError(400, "Invalid status");
  const match: Record<string, unknown> = {};
  if (text) {
    const rx = new RegExp(esc(text), "i");
    match.$or = [{ reference: rx }, { customerEmail: rx }, { customerName: rx }, { "items.sku": rx }, { orderId: rx }];
  }
  const pipeline: PipelineStage[] = [
    { $match: match },
    { $lookup: { from: SuitOrder.collection.name, localField: "order", foreignField: "_id", as: "linked", pipeline: [{ $project: { status: 1 } }] } },
    { $set: { linked: { $first: "$linked" } } },
    { $set: { customerStatus: STATUS_FROM_ORDER } },
    ...(q.status ? [{ $match: { customerStatus: q.status } }] : []),
    { $sort: { createdAt: -1, _id: -1 } },
    { $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }], total: [{ $count: "n" }] } },
  ];
  const [res] = await OrderInquiry.aggregate(pipeline);
  const docs = (res?.items ?? []) as InquiryDoc[];
  const orders = await linkedOrders(docs);
  const total = res?.total?.[0]?.n ?? 0;
  return { items: docs.map((d) => serializeForAdmin(d, d.order ? orders.get(String(d.order)) : null)), total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}

export async function adminGet(id: string) {
  const doc = (await OrderInquiry.findById(id).lean()) as unknown as InquiryDoc | null;
  if (!doc) throw new InquiryError(404, "Order inquiry not found");
  const orders = await linkedOrders([doc]);
  const out = serializeForAdmin(doc, doc.order ? orders.get(String(doc.order)) : null);
  // current prices / stock, so the boutique sees any change since checkout before confirming
  const now = doc.status === "awaiting_confirmation"
    ? await checkCartLines(doc.items.map((l) => ({ id: String(l.suitId), ...(l.variantId ? { variantId: String(l.variantId) } : {}), quantity: l.quantity })))
    : null;
  return { ...out, current: now };
}

/**
 * The boutique confirmed the order with the customer on WhatsApp: create the real order with the existing order rules
 * (stock is deducted there, atomically, never below zero) and link it. Idempotent: confirming twice returns the same order.
 * Prices: the order uses the CURRENT sale price (createOrder freezes it); if that differs from the checkout price the
 * admin must acknowledge it (acceptPriceChange) so a customer is never charged a changed price silently.
 */
export async function confirmInquiry(id: string, body: Record<string, unknown>, actor: Actor) {
  const inq = (await OrderInquiry.findById(id).lean()) as unknown as InquiryDoc | null;
  if (!inq) throw new InquiryError(404, "Order inquiry not found");
  if (inq.status === "cancelled") throw new InquiryError(409, "This inquiry was cancelled.");
  if (inq.order) return adminGet(id);

  const items = inq.items.map((l) => ({ suitId: String(l.suitId), ...(l.variantId ? { variantId: String(l.variantId) } : {}), quantity: l.quantity }));
  const check = await checkCartLines(items.map((i) => ({ id: i.suitId, ...(i.variantId ? { variantId: i.variantId } : {}), quantity: i.quantity })));
  const priceChanged = check.items.some((c, k) => c.unitPricePaise !== undefined && c.unitPricePaise !== inq.items[k].unitPricePaise);
  if (priceChanged && body.acceptPriceChange !== true) throw new InquiryError(409, "A price changed since the customer checked out. Review the current prices and confirm again to accept them.", { current: check });

  const extra = cleanText(body.notes, 800);
  const parsed = parseOrderInput({
    customer: body.customer, items, deliveryCharge: body.deliveryCharge, paymentMethod: body.paymentMethod, paymentStatus: body.paymentStatus,
    notes: `Online order ${inq.reference} (${inq.customerEmail})${extra ? ` — ${extra}` : ""}`,
    idempotencyKey: `inquiry-${inq.reference}`,
  });
  if (!parsed.ok) throw new InquiryError(400, parsed.message);
  const { order } = await createOrder(parsed.data, actor); // OrderError (e.g. 409 not enough stock) propagates

  const linked = await OrderInquiry.findOneAndUpdate(
    { _id: id, status: "awaiting_confirmation" },
    { $set: { status: "confirmed", order: order._id, orderId: order.orderId }, $push: { statusHistory: { status: "confirmed", at: new Date(), by: actor.email, note: `Order ${order.orderId} created` } } },
    { returnDocument: "after" },
  ).lean();
  if (!linked) {
    const again = (await OrderInquiry.findById(id).lean()) as unknown as InquiryDoc | null;
    if (!again || String(again.order ?? "") !== String(order._id)) throw new InquiryError(409, "The inquiry was changed by someone else. Reload it; the order was created with the same items.");
  }
  return adminGet(id);
}

/** Cancels an inquiry that was never confirmed (no stock involved). A confirmed one is cancelled on its order. */
export async function cancelInquiry(id: string, reason: string, actor: Actor) {
  const why = cleanText(reason, 500);
  if (why.length < 3) throw new InquiryError(400, "Enter a reason.");
  const updated = await OrderInquiry.findOneAndUpdate(
    { _id: id, status: "awaiting_confirmation" },
    { $set: { status: "cancelled", cancelledAt: new Date(), cancelReason: why }, $push: { statusHistory: { status: "cancelled", at: new Date(), by: actor.email, note: why } } },
    { returnDocument: "after" },
  ).lean();
  if (!updated) {
    const inq = (await OrderInquiry.findById(id).select("status orderId").lean()) as { status?: string; orderId?: string } | null;
    if (!inq) throw new InquiryError(404, "Order inquiry not found");
    throw new InquiryError(409, inq.status === "cancelled" ? "Already cancelled." : `This inquiry is confirmed as order ${inq.orderId}. Cancel that order instead (it restores the stock).`);
  }
  return adminGet(id);
}

export type { CustomerOrderStatus };
