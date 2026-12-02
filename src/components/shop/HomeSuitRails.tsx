"use client";

import { useEffect, useState } from "react";
import SuitsRail, { SuitsRailSkeleton } from "./SuitsRail";
import { fetchSuits, type PublicSuitListItem } from "@/lib/shopApi";
import { RAIL_NEW_COUNT, splitRails } from "@/lib/suitDisplay";

type Rails = { fresh: PublicSuitListItem[]; featured: PublicSuitListItem[] } | null;

// Starts loading when this file loads (before hydration); used once by the first mount, later mounts ask again.
const request = () => Promise.all([fetchSuits({ sort: "newest", limit: RAIL_NEW_COUNT }), fetchSuits({ featured: true, limit: 12 })]);
let first: ReturnType<typeof request> | null = typeof window === "undefined" ? null : request();
first?.catch(() => undefined);
const take = () => {
  const p = first ?? request();
  first = null;
  return p;
};

export default function HomeSuitRails() {
  const [rails, setRails] = useState<Rails>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    take()
      .then(([n, f]) => !cancelled && setRails(splitRails(n.items, f.items)))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, []);

  if (failed) return null;
  if (!rails) return <SuitsRailSkeleton id="new-arrivals" label="✦ Just In" title="New Arrivals" subtitle="The latest unstitched suits in our collection." />;
  return (
    <>
      <SuitsRail id="new-arrivals" label="✦ Just In" title="New Arrivals" subtitle="The latest unstitched suits in our collection." items={rails.fresh} />
      <SuitsRail id="featured-suits" label="✦ Handpicked" title="Featured Unstitched Suits" subtitle="Premium fabrics chosen by our boutique." items={rails.featured} />
    </>
  );
}
