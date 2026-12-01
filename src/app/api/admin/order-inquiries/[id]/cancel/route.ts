import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/utils";
import { requirePermission } from "@/lib/auth/permissions";
import { logAudit } from "@/lib/audit";
import { BadRequestError, cleanText, isObjectId, readJsonBody } from "@/lib/validation";
import { cancelInquiry, InquiryError } from "@/lib/inquiryService";

// Cancels an online order that was never confirmed (no stock involved).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission(req, "orders");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isObjectId(id)) return jsonError("Order inquiry not found", 404);
  try {
    const body = await readJsonBody(req);
    const out = await cancelInquiry(id, cleanText(body.reason, 500), auth.user);
    await logAudit(auth.user, "order.cancelled", { type: "order-inquiry", id }, `${out.reference}: ${out.cancelReason}`);
    return jsonOk(out);
  } catch (error) {
    if (error instanceof BadRequestError) return jsonError(error.message, 400);
    if (error instanceof InquiryError) return jsonError(error.message, error.status);
    console.error("[API /admin/order-inquiries/:id/cancel]", error instanceof Error ? error.message : error);
    return jsonError("Could not cancel the online order", 500);
  }
}
