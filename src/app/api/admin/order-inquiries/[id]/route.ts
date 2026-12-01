import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/utils";
import { requirePermission } from "@/lib/auth/permissions";
import { isObjectId } from "@/lib/validation";
import { adminGet, InquiryError } from "@/lib/inquiryService";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requirePermission(req, "orders");
  if (!auth.ok) return auth.response;
  const { id } = await params;
  if (!isObjectId(id)) return jsonError("Order inquiry not found", 404);
  try {
    return jsonOk(await adminGet(id));
  } catch (error) {
    if (error instanceof InquiryError) return jsonError(error.message, error.status);
    console.error("[API /admin/order-inquiries/:id]", error instanceof Error ? error.message : error);
    return jsonError("Could not load the online order", 500);
  }
}
