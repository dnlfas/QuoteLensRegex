"use client";

import { useState, useEffect, useRef } from "react";
import type { DigiKeyPartData } from "@/types";
import { upsertMarketPrice, deleteMarketPrice } from "@/lib/db/database";

const digiKeyCache = new Map<string, DigiKeyPartData>();

/** Read a cached Digi-Key result — tries the part's own qty first, then qty=1 fallback */
export function getCachedDigiKeyData(mpn: string, qty: number, mfg?: string): DigiKeyPartData | undefined {
  const suffix = mfg ?? "";
  return (
    digiKeyCache.get(`${mpn}:${qty}:${suffix}`) ??
    digiKeyCache.get(`${mpn}:1:${suffix}`) ??
    digiKeyCache.get(`${mpn}:${qty}:`) ??
    digiKeyCache.get(`${mpn}:1:`)
  );
}

// ── Concurrency limiter ──────────────────────────────────────────────────────
// Digi-Key returns 502/504 when hit with many simultaneous requests.
// Cap concurrent calls to 2; extras wait in a FIFO queue.
const MAX_CONCURRENT = 2;
let activeCount = 0;
const waitQueue: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount++;
    return Promise.resolve();
  }
  return new Promise((resolve) => waitQueue.push(resolve));
}

function releaseSlot(): void {
  const next = waitQueue.shift();
  if (next) {
    next(); // hand slot directly to the next waiter
  } else {
    activeCount--;
  }
}
// ─────────────────────────────────────────────────────────────────────────────

export function useDigiKey(mpn: string | undefined, qty = 1, mfg?: string) {
  const [data, setData] = useState<DigiKeyPartData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!mpn) return;

    const cacheKey = `${mpn}:${qty}:${mfg ?? ""}`;
    const cached = digiKeyCache.get(cacheKey);
    if (cached) {
      setData(cached);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    acquireSlot().then(() => {
      if (controller.signal.aborted) { releaseSlot(); return; }

      fetch("/api/digikey", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mpn, qty, mfg }),
        signal: controller.signal,
      })
        .then(async (res) => {
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const json = await res.json();
          if (json?.notFound) {
            deleteMarketPrice(mpn, "Digi-Key").catch(() => {});
            return null;
          }
          const result: DigiKeyPartData = {
            mpn,
            manufacturer: json.manufacturer,
            unitPrice: json.unitPrice,
            bestPriceAtQty: json.bestPriceAtQty,
            quantityAvailable: json.quantityAvailable,
            productUrl: json.productUrl,
            datasheetUrl: json.datasheetUrl,
            digiKeyPartNumber: json.digiKeyPartNumber,
            lastFetched: Date.now(),
          };
          digiKeyCache.set(cacheKey, result);
          const price = result.bestPriceAtQty ?? result.unitPrice;
          if (price != null) upsertMarketPrice(result.mpn, price, "Digi-Key").catch(() => {});
          return result;
        })
        .then((result) => {
          if (!controller.signal.aborted) setData(result ?? null);
        })
        .catch((err) => {
          if (err.name !== "AbortError") setError(String(err.message ?? err));
        })
        .finally(() => {
          releaseSlot();
          if (!controller.signal.aborted) setLoading(false);
        });
    });

    return () => controller.abort();
  }, [mpn, qty, mfg]);

  return { data, loading, error };
}
