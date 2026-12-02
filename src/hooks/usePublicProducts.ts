"use client";

import { useEffect, useMemo, useState } from "react";
import { PRODUCTS as FALLBACK_PRODUCTS, type Product } from "@/data/products";
import { formatPriceRange } from "@/utils/formatCurrency";
import { apiJson } from "@/lib/api/client";
import { COLLECTIONS, PRODUCTS as PRODUCTS_API } from "@/lib/api/urls";

type ApiCollection = { id: string; name: string };
type ApiProduct = {
  id: string;
  name: string;
  description: string;
  stitchingPrice: string | number;
  sliderDelayMs?: number;
  categoryId: string;
  imageUrl: string;
  imageName?: string;
  imageUrls?: string[];
};

// Same idea as usePublicServices: Home asks for the stitching-design products shortly before showing that section, without the
// full-screen loader, and the section then starts with the real products instead of the built-in samples. Used once, by the first mount.
let warmed: { collections: ApiCollection[]; products: ApiProduct[] } | null = null;
export const warmPublicProducts = async () => {
  try {
    const [cRes, pRes] = await Promise.all([
      apiJson<ApiCollection[]>(COLLECTIONS.LIST, { skipLoader: true }),
      apiJson<ApiProduct[]>(PRODUCTS_API.LIST, { skipLoader: true }),
    ]);
    warmed = { collections: cRes.data, products: pRes.data };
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

export const usePublicProducts = () => {
  const [initial] = useState(peekWarmed);
  const [collections, setCollections] = useState<ApiCollection[]>(initial?.collections ?? []);
  const [products, setProducts] = useState<ApiProduct[]>(initial?.products ?? []);

  useEffect(() => {
    if (initial) { clearWarmed(); return undefined; } // already loaded before the section was shown (used once)
    let cancelled = false;
    const load = async () => {
      const [cRes, pRes] = await Promise.all([
        apiJson<ApiCollection[]>(COLLECTIONS.LIST),
        apiJson<ApiProduct[]>(PRODUCTS_API.LIST),
      ]);
      if (cancelled) return;
      setCollections(cRes.data);
      setProducts(pRes.data);
    };

    load().catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [initial]);

  return useMemo<Product[]>(() => {
    if (products.length === 0) {
      return FALLBACK_PRODUCTS;
    }
    const byId = new Map(collections.map((c) => [c.id, c] as const));
    return products.map((product) => {
      const collection = byId.get(product.categoryId);
      const name = collection?.name ?? "Custom Designs";
      return {
        id: product.id,
        name: product.name,
        description: product.description,
        price: formatPriceRange(String(product.stitchingPrice)),
        sliderDelayMs:
          typeof product.sliderDelayMs === "number" && product.sliderDelayMs > 0
            ? product.sliderDelayMs
            : 3200,
        image: product.imageUrl,
        imageUrls:
          product.imageUrls && product.imageUrls.length > 0
            ? product.imageUrls
            : product.imageUrl
            ? [product.imageUrl]
            : [],
        category: name,
        tags: [name],
        featured: true,
      };
    });
  }, [collections, products]);
};
