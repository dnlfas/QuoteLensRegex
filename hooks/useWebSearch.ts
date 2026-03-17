"use client";

import { useState, useEffect } from "react";
import { upsertMarketPrice } from "@/lib/db/database";

export interface CrawlSource {
  url: string;
  domain: string;
  price?: number;
  inStock?: boolean;
  stockQty?: number;
}

export interface WebSearchData {
  price: number | null;
  count?: number;
  source?: string;
  searchUrl?: string;
  sources?: CrawlSource[]; // per-result domain + price from DuckDuckGo snippets
}

const cache = new Map<string, WebSearchData | null>();

export function getCachedWebSearchData(mpn: string): WebSearchData | undefined {
  const v = cache.get(mpn);
  return v === null ? undefined : v;
}

export function useWebSearch(mpn: string | undefined, enabled: boolean, mfg?: string) {
  const [data, setData] = useState<WebSearchData | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!mpn || !enabled) return;

    if (cache.has(mpn)) {
      setData(cache.get(mpn) ?? null);
      return;
    }

    setLoading(true);
    fetch("/api/websearch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mpn, mfg }),
    })
      .then((r) => r.json())
      .then((json) => {
        const result: WebSearchData | null = json?.notFound ? null : json;
        cache.set(mpn, result);
        setData(result);
        if (result?.price != null) {
          upsertMarketPrice(mpn, result.price, result.source ?? "Web Search").catch(() => {});
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [mpn, enabled]);

  return { data, loading };
}
