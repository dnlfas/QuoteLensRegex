"use client";
import { useEffect } from "react";
import { db } from "@/lib/db/database";
import { normalizeSupplierName } from "@/lib/suppliers";

export function useSupplierNormalization() {
  useEffect(() => {
    (async () => {
      const quotes = await db.quotes.toArray();
      const toUpdate = quotes.filter((q) => {
        const n = normalizeSupplierName(q.supplierName);
        return n && n !== q.supplierName;
      });
      if (toUpdate.length === 0) return;
      await db.transaction("rw", db.quotes, async () => {
        for (const q of toUpdate) {
          await db.quotes.update(q.id!, { supplierName: normalizeSupplierName(q.supplierName) });
        }
      });
    })();
  }, []);
}
