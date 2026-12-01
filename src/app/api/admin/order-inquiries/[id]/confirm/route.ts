import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/utils";
import { requirePermission } from "@/lib/auth/permissions";
import { logAudit } from "@/lib/audit";
import { rateLimit } from "@/lib/rateLimit";
import { BadRequestError, isObjectId, readJsonBody } from "@/lib/validation";
import { OrderError } from "@/lib/orderService";
import { confirmInquiry, InquiryError } from "@/lib/inquiryService";

// The customer confirmed on WhatsApp: create the real order (existing order rules: stock is deducted atomically) and link it.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission(req, "orders");
  if (!auth.ok) return auth.response;
  if (!rateLimit(`inquiry-confirm:${auth.user.id}`, 30, 60_000).allowed) return jsonError("Too many requests", 429);
  const { id } = await params;
  if (!isObjectId(id)) return jsonError("Order inquiry not found", 404);
  try {
    const out = await confirmInquiry(id, await readJsonBody(req), auth.user);
    if (out.order) await logAudit(auth.user, "order.created", { type: "order", id: out.order.id }, `${out.order.orderId} from online order ${out.reference}`, { inquiry: out.reference });
    return jsonOk(out);
  } catch (error) {
    if (error instanceof BadRequestError) return jsonError(error.message, 400);
    if (error instanceof InquiryError) return NextResponse.json({ message: error.message, ...(error.data ? { data: error.data } : {}) }, { status: error.status });
    if (error instanceof OrderError) return jsonError(error.message, error.status);
    console.error("[API /admin/order-inquiries/:id/confirm]", error instanceof Error ? error.message : error);
    return jsonError("Could not confirm the order", 500);
  }
}
