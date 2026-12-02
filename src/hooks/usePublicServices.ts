"use client";

import { useEffect, useMemo, useState } from "react";
import { SERVICES as FALLBACK_SERVICES, type Service } from "@/data/services";
import { apiJson } from "@/lib/api/client";
import { SERVICES as SERVICES_API } from "@/lib/api/urls";

type ApiService = {
  id: string;
  title: string;
  description: string;
  icon: string;
  imageUrl: string;
  active: boolean;
};

const mapServices = (data: ApiService[]): Service[] =>
  data.map((item) => ({ id: item.id, title: item.title, description: item.description, icon: item.icon, image: item.imageUrl, active: item.active }));

// Home loads this section only when a visitor scrolls near it (DeferUntilVisible). The request is made BEFORE the section is shown,
// without the full-screen loader (which would otherwise flash over the page mid-scroll), and the section then starts with the
// real services instead of the built-in sample ones. Used once by the first mount; any later mount asks again as before.
let warmed: Service[] | null = null;
export const warmPublicServices = async () => {
  try {
    const res = await apiJson<ApiService[]>(`${SERVICES_API.LIST}?active=true`, { skipLoader: true });
    warmed = Array.isArray(res.data) ? mapServices(res.data) : []; // (empty = nothing set up yet: the sample services show, as before)
  } catch {
    /* the section falls back to asking for itself */
  }
};
// Read without clearing: React may render a component twice before it is committed (while a lazy child loads), and the second
// render must see the same data. It is cleared once the component has actually mounted (see the effect).
const peekWarmed = () => warmed;
const clearWarmed = () => {
  warmed = null;
};

export const usePublicServices = () => {
  const [initial] = useState<Service[] | null>(peekWarmed);
  const [services, setServices] = useState<Service[]>(
    initial && initial.length > 0 ? initial : FALLBACK_SERVICES.filter((service) => service.active !== false),
  );

  useEffect(() => {
    if (initial) { clearWarmed(); return undefined; } // already loaded before the section was shown (used once)
    let cancelled = false;
    apiJson<ApiService[]>(`${SERVICES_API.LIST}?active=true`)
      .then((res) => {
        if (cancelled) return;
        if (!Array.isArray(res.data) || res.data.length === 0) return;
        setServices(mapServices(res.data));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initial]);

  return useMemo<Service[]>(() => services, [services]);
};
