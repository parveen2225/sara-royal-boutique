import UnstitchedSuit from "@/models/UnstitchedSuit";
import { isObjectId } from "@/lib/validation";
import { MAX_CART_LINES, MAX_LINE_QTY, lineKey, type CartIssue } from "@/lib/cartCore";
import { findVariant, hasVariants } from "@/lib/variantStock";

// Server-side cart check shared by POST /api/suit-cart/validate (read-only re-check) and customer checkout
// (POST /api/customer/orders). Prices, names, SKUs and stock ALWAYS come from the database; the client only says which
// suit / design and how many.

export type WantedLine = { id: string; variantId?: string; quantity: number };
export type CheckedLine = {
  id: string; variantId?: string; quantity: number; ok: boolean; issue?: CartIssue;
  variantCode?: string; name?: string; sku?: string; image?: string; unitPricePaise?: number; maxQuantity?: number; lineTotalPaise?: number;
};
export type CartCheck = { items: CheckedLine[]; subtotalPaise: number; canCheckout: boolean };

/** Parses `items` from a request body. Returns an error message for anything malformed (unknown ids, duplicates, bad quantities). */
export function parseCartLines(raw: unknown): { ok: true; lines: WantedLine[] } | { ok: false; message: string } {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MAX_CART_LINES) return { ok: false, message: "Cart must contain 1 to 50 items." };
  // A line is a suit, or one image variant of a suit (`variantId`): two variants of one suit are separate lines.
  const lines: WantedLine[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const row = r as { id?: unknown; variantId?: unknown; quantity?: unknown };
    const variantId = row?.variantId === undefined || row?.variantId === null || row?.variantId === "" ? undefined : row.variantId;
    if (!isObjectId(row?.id) || (variantId !== undefined && !isObjectId(variantId))) return { ok: false, message: "Cart contains an invalid or duplicate item." };
    const key = lineKey({ id: row.id, variantId });
    if (seen.has(key)) return { ok: false, message: "Cart contains an invalid or duplicate item." };
    if (typeof row.quantity !== "number" || !Number.isInteger(row.quantity) || row.quantity < 1 || row.quantity > MAX_LINE_QTY) return { ok: false, message: "Cart contains an invalid quantity." };
    seen.add(key);
    lines.push({ id: row.id, ...(variantId ? { variantId } : {}), quantity: row.quantity });
  }
  return { ok: true, lines };
}

/** Current price, stock and published status for each line. Read-only: never reserves stock or creates anything. */
export async function checkCartLines(wanted: WantedLine[]): Promise<CartCheck> {
  const docs = await UnstitchedSuit.find({ _id: { $in: wanted.map((w) => w.id) } }).lean();
  const byId = new Map(docs.map((d) => [String(d._id), d]));

  let subtotalPaise = 0;
  let canCheckout = true;
  const items = wanted.map(({ id, variantId, quantity }): CheckedLine => {
    const d = byId.get(id);
    const ref = { id, ...(variantId ? { variantId } : {}) };
    if (!d) { canCheckout = false; return { ...ref, ok: false, issue: "not_found", quantity }; }
    if (d.status !== "published") { canCheckout = false; return { ...ref, ok: false, issue: "unavailable", quantity }; }
    // Variant suits are bought per variant (own stock). A line without a variant (e.g. added before the suit got
    // variants, or from an older app) or for a removed variant cannot be checked out: the customer re-adds it.
    const v = findVariant(d, variantId);
    if (hasVariants(d) ? !v : Boolean(variantId)) { canCheckout = false; return { ...ref, ok: false, issue: "unavailable", quantity }; }
    const stock = v ? v.stock : d.stock;
    const image = v?.images?.[0]?.url ?? d.fabricImages?.[0]?.url ?? "";
    const base = { ...ref, ...(v ? { variantCode: v.code } : {}), name: d.name, sku: d.sku, image, unitPricePaise: d.salePricePaise, maxQuantity: stock, quantity };
    if (stock <= 0) { canCheckout = false; return { ...base, ok: false, issue: "out_of_stock" }; }
    if (quantity > stock) { canCheckout = false; return { ...base, ok: false, issue: "insufficient_stock" }; }
    subtotalPaise += d.salePricePaise * quantity;
    return { ...base, ok: true, lineTotalPaise: d.salePricePaise * quantity };
  });
  return { items, subtotalPaise, canCheckout };
}
