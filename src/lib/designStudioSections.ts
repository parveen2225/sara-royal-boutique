// Selection rules for the Design Studio's "Trending Designs" and "Recently Added" strips, and the single badge each card shows.
// Pure functions (no React, no network), so they are unit-tested. Nothing here invents a design, an image or a date: it only chooses
// among the real, approved public designs the API returns (`/api/design-studio/designs?approved=true`).

export type SectionDesign = {
  id: string;
  displayOrder?: number;
  createdAt?: string;
  featured?: boolean;
  trending?: boolean;
  newArrival?: boolean;
  bridalSpecial?: boolean;
  homepageShow?: boolean;
};

export type DesignBadgeKind = "trending" | "featured" | "bridal" | "new";

/** A "New" badge is only honest for a record that really was created recently. */
export const NEW_BADGE_DAYS = 30;
/** "Recently Added" only lists designs created within this many days (older records are not "recent", whatever their flags say). */
export const RECENT_WINDOW_DAYS = 90;
export const TRENDING_MIN = 5;
export const TRENDING_MAX = 6;
export const RECENT_MIN = 3;
export const RECENT_MAX = 8;

const DAY = 86_400_000;
const time = (d: SectionDesign): number => {
  const t = d.createdAt ? Date.parse(d.createdAt) : NaN;
  return Number.isFinite(t) ? t : 0;
};
/** Whole days since the record was created, or null when it has no valid date. */
export const ageInDays = (d: Pick<SectionDesign, "createdAt">, now: number): number | null => {
  const t = d.createdAt ? Date.parse(d.createdAt) : NaN;
  return Number.isFinite(t) ? Math.floor((now - t) / DAY) : null;
};
export const isFreshDesign = (d: Pick<SectionDesign, "createdAt">, now: number, days = NEW_BADGE_DAYS): boolean => {
  const age = ageInDays(d, now);
  return age !== null && age >= 0 && age <= days;
};

const byAdminOrder = (a: SectionDesign, b: SectionDesign): number =>
  (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || time(b) - time(a) || a.id.localeCompare(b.id);

/**
 * The one badge a card shows (never two). `prefer` lets a section say which flag it is about; otherwise Trending > Featured >
 * Bridal > New. "New" additionally requires the record to be genuinely recent, so old seed records never carry a fake NEW badge.
 */
export const primaryBadge = (d: SectionDesign, now: number, prefer?: DesignBadgeKind): DesignBadgeKind | null => {
  const has: Record<DesignBadgeKind, boolean> = {
    trending: Boolean(d.trending),
    featured: Boolean(d.featured),
    bridal: Boolean(d.bridalSpecial),
    new: Boolean(d.newArrival) && isFreshDesign(d, now),
  };
  if (prefer && has[prefer]) return prefer;
  return (["trending", "featured", "bridal", "new"] as const).find((k) => has[k]) ?? null;
};

/**
 * Trending: the designs the Admin marked Trending come first (in the Admin's display order), then Featured ones, then the remaining
 * approved designs, until there are at least TRENDING_MIN (when that many exist) and never more than TRENDING_MAX.
 */
export const pickTrending = <T extends SectionDesign>(designs: T[], min = TRENDING_MIN, max = TRENDING_MAX): T[] => {
  const marked = designs.filter((d) => d.trending).sort(byAdminOrder);
  const featured = designs.filter((d) => !d.trending && d.featured).sort(byAdminOrder);
  const rest = designs.filter((d) => !d.trending && !d.featured).sort(byAdminOrder);
  const picked = [...marked, ...featured];
  for (const d of rest) { if (picked.length >= min) break; picked.push(d); }
  return picked.slice(0, max);
};

/**
 * Recently Added: designs created within RECENT_WINDOW_DAYS, newest first, never repeating a Trending card, at most RECENT_MAX.
 * Fewer than RECENT_MIN genuine candidates means the strip is not shown at all (an empty or one-card strip looks broken).
 */
export const pickRecent = <T extends SectionDesign>(designs: T[], excludeIds: ReadonlySet<string>, now: number, min = RECENT_MIN, max = RECENT_MAX): T[] => {
  const list = designs
    .filter((d) => !excludeIds.has(d.id) && isFreshDesign(d, now, RECENT_WINDOW_DAYS))
    .sort((a, b) => time(b) - time(a) || (a.displayOrder ?? 0) - (b.displayOrder ?? 0) || a.id.localeCompare(b.id))
    .slice(0, max);
  return list.length >= min ? list : [];
};
