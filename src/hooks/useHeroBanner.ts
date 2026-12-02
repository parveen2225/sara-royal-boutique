"use client";

import { useEffect, useState } from "react";
import { type HeroBanner } from "@/lib/admin/types";
import { apiJson } from "@/lib/api/client";
import { HERO_BANNER } from "@/lib/api/urls";

/**
 * The active hero banner. `initial` = what the server already read ({ banner: null } = no banner is set): used as is, no request.
 * Without it (the server could not reach the database) the banner is requested in the browser.
 */
export const useHeroBanner = (initial?: { banner: HeroBanner | null }) => {
  const [banner, setBanner] = useState<HeroBanner | null>(initial?.banner ?? null);
  const [isLoading, setIsLoading] = useState(!initial);

  useEffect(() => {
    if (initial) return undefined;
    let cancelled = false;

    apiJson<HeroBanner | null>(HERO_BANNER.ACTIVE, { skipLoader: true })
      .then((res) => {
        if (!cancelled) setBanner(res.data);
      })
      .catch(() => {
        if (!cancelled) setBanner(null);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [initial]);

  return { banner, isLoading };
};
