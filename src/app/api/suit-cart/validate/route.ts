import type { NextRequest } from "next/server";
import connectMongo, { isMongoConfigured } from "@/lib/mongodb";
import { jsonError, jsonOk } from "@/lib/api/utils";
import { BadRequestError, readJsonBody } from "@/lib/validation";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { checkCartLines, parseCartLines } from "@/lib/cartValidation";

// Re-checks a cart against the database right before checkout: current price, stock and published status.
// Read-only: it never reserves stock or creates anything. (The same check guards customer checkout, see lib/cartValidation.)
export async function POST(req: NextRequest) {
  if (!rateLimit(`cartval:${clientIp(req.headers)}`, 60, 60_000).allowed) return jsonError("Too many requests", 429);
  try {
    const body = await readJsonBody(req, 32 * 1024);
    const parsed = parseCartLines(body.items);
    if (!parsed.ok) return jsonError(parsed.message, 400);
    if (!isMongoConfigured()) return jsonError("Service unavailable", 503);
    await connectMongo();
    return jsonOk(await checkCartLines(parsed.lines));
  } catch (error) {
    if (error instanceof BadRequestError) return jsonError(error.message, 400);
    console.error("[API /suit-cart/validate]", error instanceof Error ? error.message : error);
    return jsonError("Could not validate cart", 500);
  }
}
