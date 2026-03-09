"use client";

import { useEffect, useRef } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/database";
import type { Quote, RequiredPart, ProjectSnapshot } from "@/types";

interface QuoteSyncItem {
  mpn: string;
  supplierName: string;
  unitPriceUsd: number;
  leadTime?: string;
  condition: string;
  qty: number;
}

function extractSyncItems(parts: RequiredPart[], quotes: Quote[]): QuoteSyncItem[] {
  const partsById = new Map(parts.map((p) => [p.id!, p]));
  return quotes
    .filter((q) => q.unitPriceUsd > 0)
    .map((q) => ({
      mpn: partsById.get(q.partId)?.mpn ?? q.mpn,
      supplierName: q.supplierName,
      unitPriceUsd: q.unitPriceUsd,
      leadTime: q.leadTime,
      condition: q.condition,
      qty: q.qty,
    }));
}

export function useQLSync() {
  // Watch active session
  const activeQuotes = useLiveQuery(() => db.quotes.toArray(), []);
  const activeParts = useLiveQuery(() => db.requiredParts.toArray(), []);
  // Watch saved projects
  const projects = useLiveQuery(() => db.projects.toArray(), []);
  // Watch persisted Digi-Key market prices
  const marketPricesData = useLiveQuery(() => db.marketPrices.toArray(), []);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (activeQuotes === undefined || activeParts === undefined || projects === undefined || marketPricesData === undefined) return;

    // Collect quotes from active session
    const allItems: QuoteSyncItem[] = extractSyncItems(activeParts, activeQuotes);

    // Collect quotes from all saved project snapshots
    for (const project of projects) {
      try {
        const { parts, quotes } = JSON.parse(project.snapshot) as ProjectSnapshot;
        allItems.push(...extractSyncItems(parts, quotes));
      } catch {
        // skip malformed snapshots
      }
    }

    // Deduplicate by mpn+supplier (keep lowest price)
    const deduped = new Map<string, QuoteSyncItem>();
    for (const item of allItems) {
      const key = `${item.mpn.toUpperCase()}||${item.supplierName.toUpperCase()}`;
      const existing = deduped.get(key);
      if (!existing || item.unitPriceUsd < existing.unitPriceUsd) {
        deduped.set(key, item);
      }
    }

    const quotesPayload = [...deduped.values()];
    const marketPricesPayload = marketPricesData.map(({ mpn, unitPrice, source }) => ({ mpn, unitPrice, source }));

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      fetch("/api/ql-sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotes: quotesPayload, marketPrices: marketPricesPayload }),
      }).catch(() => {});
    }, 1000);

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [activeQuotes, activeParts, projects, marketPricesData]);
}
