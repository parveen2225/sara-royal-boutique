"use client";

import React, { useState } from "react";
import type { StudioDesign } from "@/lib/admin/types";
import { primaryBadge, type DesignBadgeKind } from "@/lib/designStudioSections";

type DesignBadgesProps = {
  design: Pick<StudioDesign, "featured" | "trending" | "newArrival" | "bridalSpecial" | "createdAt" | "id" | "displayOrder">;
  /** Force a badge (or none with null); omitted = the design's single primary badge. */
  badge?: DesignBadgeKind | null;
};

const LABEL: Record<DesignBadgeKind, string> = { trending: "Trending", featured: "Featured", bridal: "Bridal", new: "New" };

// One primary badge per card (never a stack). "New" only shows for a record that was really created recently.
const DesignBadges: React.FC<DesignBadgesProps> = ({ design, badge }) => {
  const [now] = useState(() => Date.now());
  const kind = badge === undefined ? primaryBadge(design, now) : badge;
  if (!kind) return null;
  return (
    <div className="ds_card_badges">
      <span className={`ds_badge ds_badge_${kind}`}>{LABEL[kind]}</span>
    </div>
  );
};

export default DesignBadges;
