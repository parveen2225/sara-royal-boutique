import type { NextRequest } from "next/server";
import { jsonError, jsonOk } from "@/lib/api/utils";
import { requirePermission } from "@/lib/auth/permissions";
import { adminList, InquiryError } from "@/lib/inquiryService";

export const dynamic = "force-dynamic";

// Online order inquiries (customer WhatsApp checkouts). Same permission as Suit Orders.
export async function GET(req: NextRequest) {
  const auth = await requirePermission(req, "orders");
  if (!auth.ok) return auth.response;
  const p = req.nextUrl.searchParams;
  try {
    return jsonOk(await adminList({ q: p.get("q") ?? "", status: p.get("status") ?? "", page: Number(p.get("page") ?? 1), limit: Number(p.get("limit") ?? 20) }));
  } catch (error) {
    if (error instanceof InquiryError) return jsonError(error.message, error.status);
    console.error("[API /admin/order-inquiries]", error instanceof Error ? error.message : error);
    return jsonError("Could not load online orders", 500);
  }
}
