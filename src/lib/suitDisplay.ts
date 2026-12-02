// Small, dependency-free display rules for suits (unit-tested in tests/suit-display.unit.test.mjs).
import type { PublicSuitListItem } from "@/lib/shopApi";

const NEW_COUNT = 4;
const FEATURED_COUNT = 4;
const MIN_FEATURED = 2; // a "Featured" row of one lonely card looks like a mistake: it is left out instead

/**
 * Splits the catalogue between the two Home rows so no suit appears in both: "New Arrivals" is always the newest suits;
 * "Featured" is the featured-flagged suits that are not already in New Arrivals. With too few distinct suits Featured is hidden
 * (the same four cards twice added nothing). The suits themselves (prices, discounts, designs, stock) are passed through untouched.
 */
export function splitRails(newest: PublicSuitListItem[], featured: PublicSuitListItem[]) {
  const fresh = newest.slice(0, NEW_COUNT);
  const taken = new Set(fresh.map((s) => s.id));
  const rest = featured.filter((s) => !taken.has(s.id)).slice(0, FEATURED_COUNT);
  return { fresh, featured: rest.length >= MIN_FEATURED ? rest : [] };
}

export const RAIL_NEW_COUNT = NEW_COUNT;

/** "1 design" / "2 designs". */
export const designCountLabel = (n: number) => `${n} ${n === 1 ? "design" : "designs"}`;

/**
 * The colour to show on the suit page. A number on its own ("4") is not a colour: on the live data it is the number of designs,
 * which the design picker already shows ("Choose design 2 of 4"), so it is left out. Real colours pass through unchanged.
 */
export const displayColour = (color: string | undefined | null) => {
  const c = (color ?? "").trim();
  return c && !/^\d+$/.test(c) ? c : "";
};
