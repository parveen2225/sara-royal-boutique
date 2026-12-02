"use client";

import { useEffect, useState } from "react";
import SuitsRail, { SuitsRailSkeleton } from "./SuitsRail";
import { fetchSuits, type PublicSuitListItem } from "@/lib/shopApi";
import { RAIL_NEW_COUNT, splitRails } from "@/lib/suitDisplay";

type Rails = { fresh: PublicSuitListItem[]; featured: PublicSuitListItem[] } | null;

/** `initial`: the two rows as the server already built them (no request); without it they are requested in the browser. */
export default function HomeSuitRails({ initial }: { initial?: { fresh: PublicSuitListItem[]; featured: PublicSuitListItem[] } }) {
  const [rails, setRails] = useState<Rails>(initial ?? null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (initial) return undefined;
    let cancelled = false;
    Promise.all([fetchSuits({ sort: "newest", limit: RAIL_NEW_COUNT }), fetchSuits({ featured: true, limit: 12 })])
      .then(([n, f]) => !cancelled && setRails(splitRails(n.items, f.items)))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [initial]);

  if (failed) return null;
  if (!rails) return <SuitsRailSkeleton id="new-arrivals" label="✦ Just In" title="New Arrivals" subtitle="The latest unstitched suits in our collection." />;
  return (
    <>
      <SuitsRail id="new-arrivals" label="✦ Just In" title="New Arrivals" subtitle="The latest unstitched suits in our collection." items={rails.fresh} />
      <SuitsRail id="featured-suits" label="✦ Handpicked" title="Featured Unstitched Suits" subtitle="Premium fabrics chosen by our boutique." items={rails.featured} />
    </>
  );
}
