import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { pickTrending, pickRecent, primaryBadge, isFreshDesign, NEW_BADGE_DAYS, RECENT_WINDOW_DAYS } from "../src/lib/designStudioSections.ts";

const NOW = Date.parse("2026-12-08T12:00:00Z");
const ago = (days) => new Date(NOW - days * 86_400_000).toISOString();
const d = (id, o = {}) => ({ id, displayOrder: 0, createdAt: ago(200), ...o });

test("primaryBadge: never more than one badge; New only for genuinely recent records", () => {
  assert.equal(primaryBadge(d("a", { trending: true, featured: true, newArrival: true, bridalSpecial: true, createdAt: ago(2) }), NOW), "trending");
  assert.equal(primaryBadge(d("a", { featured: true, newArrival: true, createdAt: ago(2) }), NOW), "featured");
  assert.equal(primaryBadge(d("a", { newArrival: true, createdAt: ago(2) }), NOW), "new");
  assert.equal(primaryBadge(d("a", { newArrival: true, createdAt: ago(200) }), NOW), null, "a 200-day-old record never gets a NEW badge");
  assert.equal(primaryBadge(d("a", { newArrival: true, createdAt: undefined }), NOW), null, "no date, no NEW badge");
  assert.equal(primaryBadge(d("a", { newArrival: true, createdAt: ago(-5) }), NOW), null, "a future date is not 'new'");
  assert.equal(primaryBadge(d("a", { trending: true, newArrival: true, createdAt: ago(2) }), NOW, "new"), "new", "a section can prefer its own badge");
  assert.equal(primaryBadge(d("a", { featured: true }), NOW, "trending"), "featured", "falls back to the one flag it has");
  assert.equal(primaryBadge(d("a"), NOW), null);
  assert.ok(isFreshDesign(d("a", { createdAt: ago(NEW_BADGE_DAYS) }), NOW)); assert.ok(!isFreshDesign(d("a", { createdAt: ago(NEW_BADGE_DAYS + 1) }), NOW));
});

test("pickTrending: Admin-marked first (Admin order), then featured, then top-up to 5; at most 6; no duplicates", () => {
  const all = [d("t2", { trending: true, displayOrder: 2 }), d("t1", { trending: true, displayOrder: 1 }), d("f", { featured: true }), d("x1", { displayOrder: 5 }), d("x2", { displayOrder: 6 }), d("x3", { displayOrder: 7 }), d("x4", { displayOrder: 8 })];
  assert.deepEqual(pickTrending(all).map((x) => x.id), ["t1", "t2", "f", "x1", "x2"], "marked, featured, then top-up to the minimum of 5");
  const many = Array.from({ length: 9 }, (_, i) => d("m" + i, { trending: true, displayOrder: i }));
  assert.equal(pickTrending(many).length, 6, "capped at 6");
  assert.deepEqual(pickTrending([d("only", { trending: true })]).map((x) => x.id), ["only"], "fewer than 5 available: shows what exists, invents nothing");
  assert.deepEqual(pickTrending([]), []);
  assert.equal(new Set(pickTrending(all).map((x) => x.id)).size, pickTrending(all).length);
});

test("pickRecent: only genuinely recent, newest first, no Trending repeats, hidden below 3, at most 8", () => {
  const recent = [d("r1", { createdAt: ago(3) }), d("r2", { createdAt: ago(10) }), d("r3", { createdAt: ago(1) }), d("r4", { createdAt: ago(40) }), d("old", { createdAt: ago(RECENT_WINDOW_DAYS + 1), newArrival: true }), d("trend", { createdAt: ago(2) })];
  const out = pickRecent(recent, new Set(["trend"]), NOW);
  assert.deepEqual(out.map((x) => x.id), ["r3", "r1", "r2", "r4"], "newest first; old record excluded even with newArrival; trending card excluded");
  assert.deepEqual(pickRecent([d("r1", { createdAt: ago(1) }), d("r2", { createdAt: ago(2) })], new Set(), NOW), [], "fewer than 3: the strip is not shown");
  assert.deepEqual(pickRecent(Array.from({ length: 6 }, (_, i) => d("o" + i, { newArrival: true })), new Set(), NOW), [], "old seed records are not 'recent' whatever their flags say");
  assert.equal(pickRecent(Array.from({ length: 12 }, (_, i) => d("n" + i, { createdAt: ago(i) })), new Set(), NOW).length, 8, "capped at 8");
});

test("designs API: ?approved=true is opt-in, flag-independent, never falls back to seed data; the sections use it", () => {
  const route = fs.readFileSync("src/app/api/design-studio/designs/route.ts", "utf8");
  assert.match(route, /params\.get\("approved"\) === "true"/);
  assert.match(route, /isApprovedImage\(sub\.image\) \|\| !designMatchesStyle/, "style picture must be an approved one and the design must be that style");
  assert.match(route, /!approvedOnlyMode\(\) && !approvedOnly/, "no seed fallback when approved=true");
  const hook = fs.readFileSync("src/hooks/useDesignStudio.ts", "utf8");
  assert.match(hook, /approved \? \[\] : getFallbackDesigns/, "client never falls back to the seed catalogue for the approved strips");
  const page = fs.readFileSync("src/components/boutique/DesignStudio/DesignStudioPage.tsx", "utf8");
  assert.match(page, /useDesigns\(\{ approved: true \}\)/); assert.match(page, /pickTrending\(/); assert.match(page, /pickRecent\(/);
  const badges = fs.readFileSync("src/components/boutique/DesignStudio/DesignBadges.tsx", "utf8");
  assert.doesNotMatch(badges, /design\.trending &&|design\.featured &&|design\.newArrival &&/, "badges are no longer stacked from every flag");
});
