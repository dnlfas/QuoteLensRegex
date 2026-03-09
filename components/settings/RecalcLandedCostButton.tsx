"use client";

import { useState } from "react";
import { db } from "@/lib/db/database";
import { computeLandedCost, isFreeShippingSupplier } from "@/hooks/useLandedCost";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";

export function RecalcLandedCostButton() {
  const { toast } = useToast();
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  async function handleRecalc() {
    setRunning(true);
    setProgress(null);
    try {
      const allQuotes = await db.quotes.toArray();
      if (allQuotes.length === 0) {
        toast("No saved quotes to recalculate.", "info");
        return;
      }

      // Fetch weights for all unique MPNs in parallel
      const uniqueMpns = [...new Set(allQuotes.map((q) => q.mpn))];
      setProgress(`Fetching weights for ${uniqueMpns.length} unique MPN(s)…`);

      const weightMap = new Map<string, number>();
      const datasheetMap = new Map<string, string>();
      await Promise.allSettled(
        uniqueMpns.map(async (mpn) => {
          try {
            const resp = await fetch("/api/part-weight", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mpn }),
            });
            const json = await resp.json();
            if (typeof json.weightKg === "number" && json.weightKg > 0) {
              weightMap.set(mpn, json.weightKg);
            }
            if (typeof json.datasheetUrl === "string" && json.datasheetUrl) {
              datasheetMap.set(mpn, json.datasheetUrl);
            }
          } catch { /* ignore */ }
        })
      );

      // Persist fetched weights back to requiredParts so the dashboard can display them
      const allParts = await db.requiredParts.toArray();
      await Promise.all(
        allParts.map((part) => {
          const w = weightMap.get(part.mpn);
          const d = datasheetMap.get(part.mpn);
          if (w != null || d != null) {
            return db.requiredParts.update(part.id!, {
              ...(w != null && { weightKg: w }),
              ...(d != null && { datasheetUrl: d }),
            });
          }
          return Promise.resolve();
        })
      );

      // Recompute and update each quote
      setProgress(`Recalculating ${allQuotes.length} quote(s)…`);
      let updated = 0;
      let loggedFirst = false;
      for (const quote of allQuotes) {
        const weightKg = weightMap.get(quote.mpn);
        const freeShipping = isFreeShippingSupplier(quote.supplierName);
        const breakdown = await computeLandedCost({
          unitPriceUsd: quote.unitPriceUsd,
          qty: quote.qty,
          weightKg: freeShipping ? undefined : weightKg,
          shippingOverride: freeShipping ? 0 : undefined,
          supplierCountry: quote.supplierCountry,
        });
        if (!loggedFirst) {
          console.log(`[recalc] first quote ${quote.mpn} (${quote.supplierName}): freeShipping=${freeShipping} weightKg=${weightKg ?? "null"} → landedCost=${breakdown.landedCost} shippingPerUnit=${breakdown.shippingPerUnit} duty=${breakdown.dutyAmount}`);
          loggedFirst = true;
        }
        await db.quotes.update(quote.id!, {
          landedCost: breakdown.landedCost,
          shippingCost: breakdown.shippingPerUnit * quote.qty,
        });
        updated++;
      }

      const weightedCount = weightMap.size;
      toast(
        `Updated ${updated} quote(s). Weight data found for ${weightedCount}/${uniqueMpns.length} MPN(s).`,
        "success"
      );
    } catch (err) {
      toast(`Recalculation failed: ${String(err)}`, "error");
    } finally {
      setRunning(false);
      setProgress(null);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button onClick={handleRecalc} loading={running} variant="secondary">
        {running ? (progress ?? "Working…") : "Recalculate Landed Costs"}
      </Button>
      <p className="text-xs text-gray-400">
        Looks up real part weights from Digi-Key / Nexar and recomputes landed cost for all saved quotes.
      </p>
    </div>
  );
}
