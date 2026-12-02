import test from "node:test";
import assert from "node:assert/strict";
import { designCountLabel, displayColour, splitRails } from "../src/lib/suitDisplay.ts";

const suit = (n) => ({ id: `s${n}`, sku: `SR-000${n}`, name: `Suit ${n}` });
const list = (...ns) => ns.map(suit);

test("Home rows never repeat a suit: New Arrivals = newest 4, Featured = flagged suits not already shown", () => {
  const all = list(8, 7, 6, 5, 4, 3, 2, 1); // newest first; every suit is flagged featured (as on the live shop)
  const r = splitRails(all.slice(0, 4), all);
  assert.deepEqual(r.fresh.map((s) => s.id), ["s8", "s7", "s6", "s5"]);
  assert.deepEqual(r.featured.map((s) => s.id), ["s4", "s3", "s2", "s1"]);
  assert.equal(r.fresh.filter((s) => r.featured.some((f) => f.id === s.id)).length, 0);
});

test("with too few distinct suits Featured is hidden instead of repeating New Arrivals", () => {
  const four = list(4, 3, 2, 1);
  assert.deepEqual(splitRails(four, four), { fresh: four, featured: [] });
  const five = list(5, 4, 3, 2, 1); // only one suit left over: a one-card row is left out
  assert.equal(splitRails(five.slice(0, 4), five).featured.length, 0);
  assert.equal(splitRails(list(6, 5, 4, 3), list(6, 5, 4, 3, 2, 1)).featured.length, 2); // two left over: shown
  assert.deepEqual(splitRails([], []), { fresh: [], featured: [] });
});

test("suits are passed through untouched (same objects: prices, discounts, designs and stock are never rewritten)", () => {
  const all = list(3, 2, 1);
  const r = splitRails(all, all);
  assert.ok(r.fresh.every((s, i) => s === all[i]));
});

test('"1 design" is singular, everything else plural', () => {
  assert.equal(designCountLabel(1), "1 design");
  for (const n of [0, 2, 4, 12]) assert.equal(designCountLabel(n), `${n} designs`);
});

test('a bare number is not shown as a colour ("Color: 4"); real colours are', () => {
  for (const c of ["4", " 12 ", "007", "", "  ", null, undefined]) assert.equal(displayColour(c), "", String(c));
  for (const c of ["Rose", "Navy Blue", "4 Colours", "Maroon / Gold"]) assert.equal(displayColour(c), c);
});
