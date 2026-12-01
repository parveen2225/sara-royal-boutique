import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/utils";
import { BadRequestError, isIdempotencyKey, readJsonBody } from "@/lib/validation";
import { rateLimit } from "@/lib/rateLimit";
import { parseCartLines } from "@/lib/cartValidation";
import { authenticateCustomer, NO_STORE } from "@/lib/customerAuth/routeAuth";
import { createInquiry, InquiryError, inquiryWhatsAppUrl, listForCustomer, serializeForCustomer } from "@/lib/inquiryService";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The signed-in customer's orders (newest first). Only their own: the UID comes from the verified token. */
export async function GET(req: NextRequest) {
  const a = await authenticateCustomer(req, "orders", 60);
  if ("error" in a) return a.error;
  return NextResponse.json({ data: { items: await listForCustomer(a.customer.uid) } }, { headers: NO_STORE });
}

/**
 * WhatsApp checkout for a verified customer. Body: { items: [{ id, variantId?, quantity }], idempotencyKey?, source? }.
 * Prices, names and stock are taken from the database (anything else in the body is ignored). Creates an order
 * INQUIRY ("Awaiting Confirmation") and returns the prefilled WhatsApp link with its reference. Nothing is confirmed,
 * paid or deducted from stock here; the cart is not touched.
 */
export async function POST(req: NextRequest) {
  const a = await authenticateCustomer(req, "checkout", 30);
  if ("error" in a) return a.error;
  if (!rateLimit(`checkout-uid:${a.customer.uid}`, 10, 60_000).allowed) return jsonError("Too many checkout attempts. Please wait a minute.", 429);
  try {
    const body = await readJsonBody(req, 32 * 1024);
    const parsed = parseCartLines(body.items);
    if (!parsed.ok) return jsonError(parsed.message, 400);
    if (body.idempotencyKey !== undefined && !isIdempotencyKey(body.idempotencyKey)) return jsonError("Invalid checkout key.", 400);
    const source = body.source === "app" ? "app" : "website";
    const { inquiry, duplicate } = await createInquiry(a.customer, parsed.lines, { idempotencyKey: body.idempotencyKey as string | undefined, source });
    const whatsappUrl = await inquiryWhatsAppUrl(inquiry);
    return NextResponse.json({ data: { order: serializeForCustomer(inquiry), whatsappUrl, duplicate } }, { status: duplicate ? 200 : 201, headers: NO_STORE });
  } catch (error) {
    if (error instanceof BadRequestError) return jsonError(error.message, 400);
    if (error instanceof InquiryError) return NextResponse.json({ message: error.message, ...(error.data ? { data: error.data } : {}) }, { status: error.status, headers: NO_STORE });
    console.error("[API /customer/orders POST]", error instanceof Error ? error.message : error);
    return jsonError("We could not start your checkout. Please try again.", 500);
  }
}
