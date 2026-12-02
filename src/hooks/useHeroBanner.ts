"use client";

import { useEffect, useState } from "react";
import { type HeroBanner } from "@/lib/admin/types";
import { apiJson } from "@/lib/api/client";
import { HERO_BANNER } from "@/lib/api/urls";

// The request starts as soon as this file loads (before React has hydrated the page), so the poster is not delayed by hydration.
// It is used once, by the first mount; later mounts (coming back to Home) ask again so an admin change shows up.
const request = () => apiJson<HeroBanner | null>(HERO_BANNER.ACTIVE, { skipLoader: true });
let first: ReturnType<typeof request> | null = typeof window === "undefined" ? null : request();
first?.catch(() => undefined);
const take = () => {
  const p = first ?? request();
  first = null;
  return p;
};

export const useHeroBanner = () => {
  const [banner, setBanner] = useState<HeroBanner | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    take()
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
  }, []);

  return { banner, isLoading };
};
