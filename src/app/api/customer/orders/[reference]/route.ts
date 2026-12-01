import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/api/utils";
import { authenticateCustomer, NO_STORE } from "@/lib/customerAuth/routeAuth";
import { getForCustomer, InquiryError } from "@/lib/inquiryService";
import { isInquiryRef } from "@/lib/orderInquiryStatus";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** One of the signed-in customer's orders. Someone else's reference returns 404 (the query is scoped to the token's UID). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ reference: string }> }) {
  const a = await authenticateCustomer(req, "orders", 60);
  if ("error" in a) return a.error;
  const { reference } = await params;
  if (!isInquiryRef(reference)) return jsonError("Order not found.", 404);
  try {
    return NextResponse.json({ data: await getForCustomer(a.customer.uid, reference) }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof InquiryError) return jsonError(error.message, error.status);
    console.error("[API /customer/orders/:ref]", error instanceof Error ? error.message : error);
    return jsonError("Could not load this order.", 500);
  }
}
