"use client";

import { useState, useEffect, useRef } from "react";
import type { MouserPartData } from "@/types";
import { upsertMarketPrice, deleteMarketPrice } from "@/lib/db/database";

const mouserCache = new Map<string, MouserPartData>();

/** Read a cached Mouser result — tries the part's own qty first, then qty=1 fallback */
export function getCachedMouserData(mpn: string, qty: number): MouserPartData | undefined {
  return mouserCache.get(`${mpn}:${qty}`) ?? mouserCache.get(`${mpn}:1`);
}

export function useMouser(mpn: string | undefined, qty = 1) {
  const [data, setData] = useState<MouserPartData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!mpn) return;

    const cacheKey = `${mpn}:${qty}`;
    const cached = mouserCache.get(cacheKey) ?? mouserCache.get(`${mpn}:1`);
    if (cached) {
      setData(cached);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    fetch("/api/mouser", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mpn, qty }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json?.notFound) {
          deleteMarketPrice(mpn, "Mouser").catch(() => {});
          return null;
        }
        const result: MouserPartData = {
          mpn,
          manufacturer: json.manufacturer,
          unitPrice: json.unitPrice,
          bestPriceAtQty: json.bestPriceAtQty,
          quantityAvailable: json.quantityAvailable,
          productUrl: json.productUrl,
          datasheetUrl: json.datasheetUrl,
          mouserPartNumber: json.mouserPartNumber,
          weightKg: json.weightKg,
          lastFetched: Date.now(),
        };
        mouserCache.set(cacheKey, result);
        const price = result.bestPriceAtQty ?? result.unitPrice;
        if (price != null) upsertMarketPrice(result.mpn, price, "Mouser").catch(() => {});
        return result;
      })
      .then((result) => {
        if (!controller.signal.aborted) setData(result ?? null);
      })
      .catch((err) => {
        if (err.name !== "AbortError") setError(String(err.message ?? err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [mpn, qty]);

  return { data, loading, error };
}
