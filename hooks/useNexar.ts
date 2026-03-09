"use client";

import { useState, useEffect, useRef } from "react";
import type { NexarPartData } from "@/types";

const nexarCache = new Map<string, NexarPartData>();

export function getCachedNexarData(mpn: string, qty: number): NexarPartData | undefined {
  return nexarCache.get(`${mpn}:${qty}`) ?? nexarCache.get(`${mpn}:1`);
}

export function useNexar(mpn: string | undefined, qty = 1) {
  const [data, setData] = useState<NexarPartData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!mpn) return;

    const cacheKey = `${mpn}:${qty}`;
    const cached = nexarCache.get(cacheKey);
    if (cached) {
      setData(cached);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    fetch("/api/nexar", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mpn, qty }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json = await res.json();
        if (json?.notFound) return null;
        const result: NexarPartData = {
          mpn,
          medianPrice: json.medianPrice,
          totalStock: json.totalStock,
          manufacturer: json.manufacturer,
          imageUrl: json.imageUrl,
          datasheetUrl: json.datasheetUrl,
          bestAuthPrice: json.bestAuthPrice,
          bestAuthDistributor: json.bestAuthDistributor,
          bestAuthStock: json.bestAuthStock,
          lastFetched: Date.now(),
        };
        nexarCache.set(cacheKey, result);
        return result;
      })
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
        }
      })
      .catch((err) => {
        if (err.name !== "AbortError") {
          setError(String(err.message ?? err));
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    return () => controller.abort();
  }, [mpn, qty]);

  return { data, loading, error };
}
