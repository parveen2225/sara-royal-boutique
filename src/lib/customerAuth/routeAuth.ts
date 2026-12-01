import type { NextRequest } from "next/server";
import connectMongo, { isMongoConfigured } from "@/lib/mongodb";
import { jsonError } from "@/lib/api/utils";
import { clientIp, rateLimit } from "@/lib/rateLimit";
import { CustomerAuthError, requireVerifiedCustomer, type VerifiedCustomer } from "@/lib/customerAuth/verifyToken";

export const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * Customer API guard: rate limit (per IP), then the verified Firebase ID token (Bearer header) is the ONLY source of
 * identity. Routes never accept a UID from the client. No cookies are read (the admin session is never involved).
 */
export async function authenticateCustomer(req: NextRequest, scope: string, limitPerMinute: number): Promise<{ customer: VerifiedCustomer } | { error: Response }> {
  if (!rateLimit(`customer-${scope}:${clientIp(req.headers)}`, limitPerMinute, 60_000).allowed) return { error: jsonError("Too many requests. Please wait a minute.", 429) };
  try {
    const customer = await requireVerifiedCustomer(req.headers);
    if (!isMongoConfigured()) return { error: jsonError("Your account is temporarily unavailable. Please try again later.", 503) };
    await connectMongo();
    return { customer };
  } catch (e) {
    if (e instanceof CustomerAuthError) return { error: jsonError(e.message, e.status) };
    console.error(`[API /customer/${scope}] auth failed`, e instanceof Error ? e.name : "error"); // never the token
    return { error: jsonError("Your account is temporarily unavailable. Please try again later.", 503) };
  }
}
