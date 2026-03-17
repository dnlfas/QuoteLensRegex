"use client";

import { useState } from "react";
import { db, getSetting, getPersistedMarketPrice } from "@/lib/db/database";
import { buildExportWorkbook, downloadWorkbook } from "@/lib/export/xlsxBuilder";
import { getCachedDigiKeyData } from "@/hooks/useDigiKey";
import { getCachedMouserData } from "@/hooks/useMouser";
import { getCachedWebSearchData } from "@/hooks/useWebSearch";
import type { MarketPrice, RequiredPart } from "@/types";

async function resolveDigiKeyPrices(parts: RequiredPart[]): Promise<Record<string, MarketPrice>> {
  const result: Record<string, MarketPrice> = {};
  for (const part of parts) {
    const mpnKey = part.mpn.toUpperCase();
    const cached = getCachedDigiKeyData(part.mpn, part.qty);
    const price = cached?.bestPriceAtQty ?? cached?.unitPrice;
    if (price != null) {
      result[mpnKey] = { unitPrice: price, source: "Digi-Key" };
      continue;
    }
    // Fall back to Dexie
    const persisted = await getPersistedMarketPrice(part.mpn, "Digi-Key");
    if (persisted) {
      result[mpnKey] = { unitPrice: persisted.unitPrice, source: "Digi-Key" };
    }
  }
  return result;
}

async function resolveMouserPrices(parts: RequiredPart[]): Promise<Record<string, MarketPrice>> {
  const result: Record<string, MarketPrice> = {};
  for (const part of parts) {
    const mpnKey = part.mpn.toUpperCase();
    const cached = getCachedMouserData(part.mpn, part.qty);
    const price = cached?.bestPriceAtQty ?? cached?.unitPrice;
    if (price != null) {
      result[mpnKey] = { unitPrice: price, source: "Mouser" };
      continue;
    }
    // Fall back to Dexie
    const persisted = await getPersistedMarketPrice(part.mpn, "Mouser");
    if (persisted) {
      result[mpnKey] = { unitPrice: persisted.unitPrice, source: "Mouser" };
    }
  }
  return result;
}

async function resolveWebPrices(parts: RequiredPart[]): Promise<Record<string, MarketPrice>> {
  const result: Record<string, MarketPrice> = {};
  for (const part of parts) {
    const mpnKey = part.mpn.toUpperCase();
    const cached = getCachedWebSearchData(part.mpn);
    if (cached?.price != null) {
      result[mpnKey] = { unitPrice: cached.price, source: "Web", url: cached.searchUrl };
      continue;
    }
    // Fall back to Dexie
    const persisted = await getPersistedMarketPrice(part.mpn, "Web Search");
    if (persisted) {
      result[mpnKey] = { unitPrice: persisted.unitPrice, source: "Web" };
    }
  }
  return result;
}

export function useExport() {
  const [exporting, setExporting] = useState(false);

  async function exportAll() {
    setExporting(true);
    try {
      const parts = await db.requiredParts.orderBy("id").toArray();
      const quotesByPartId: Record<number, Awaited<ReturnType<typeof db.quotes.toArray>>[0][]> = {};

      for (const part of parts) {
        quotesByPartId[part.id!] = await db.quotes
          .where("partId")
          .equals(part.id!)
          .sortBy("landedCost");
      }

      const [digiKeyPrices, mouserPrices, webPrices] = await Promise.all([
        resolveDigiKeyPrices(parts),
        resolveMouserPrices(parts),
        resolveWebPrices(parts),
      ]);
      const wb = await buildExportWorkbook({ parts, quotesByPartId, digiKeyPrices, mouserPrices, webPrices });
      const timestamp = new Date().toISOString().slice(0, 10);
      const customer = await getSetting("customerName");
      const prefix = customer?.trim() || "QuoteLens";
      await downloadWorkbook(wb, `${prefix}-${timestamp}.xlsx`);
    } finally {
      setExporting(false);
    }
  }

  async function exportParts(partIds: number[]) {
    setExporting(true);
    try {
      const parts = await db.requiredParts
        .where("id")
        .anyOf(partIds)
        .sortBy("id");
      const quotesByPartId: Record<number, Awaited<ReturnType<typeof db.quotes.toArray>>[0][]> = {};

      for (const part of parts) {
        quotesByPartId[part.id!] = await db.quotes
          .where("partId")
          .equals(part.id!)
          .sortBy("landedCost");
      }

      const [digiKeyPrices, mouserPrices, webPrices] = await Promise.all([
        resolveDigiKeyPrices(parts),
        resolveMouserPrices(parts),
        resolveWebPrices(parts),
      ]);
      const wb = await buildExportWorkbook({ parts, quotesByPartId, digiKeyPrices, mouserPrices, webPrices });
      const timestamp = new Date().toISOString().slice(0, 10);
      const customer = await getSetting("customerName");
      const prefix = customer?.trim() || "QuoteLens";
      await downloadWorkbook(wb, `${prefix}-${timestamp}.xlsx`);
    } finally {
      setExporting(false);
    }
  }

  return { exportAll, exportParts, exporting };
}
