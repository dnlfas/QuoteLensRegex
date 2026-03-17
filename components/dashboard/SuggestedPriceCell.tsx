"use client";

import { useState } from "react";
import { useDigiKey } from "@/hooks/useDigiKey";
import { useWebSearch } from "@/hooks/useWebSearch";
import { calculateSuggestedPrice, type SuggestedPriceResult } from "@/lib/selling-price/calculator";
import type { Quote } from "@/types";

interface SuggestedPriceCellProps {
  mpn: string;
  qty: number;
  allQuotes: Quote[];
  weightKg?: number;
  enabled: boolean; // mirrors nexarEnabled — reuses the cached DK fetch
  mfg?: string;
}

function fmt(n: number, dp = 4) {
  return n.toFixed(dp);
}

function BreakdownModal({
  mpn,
  result,
  weightEstimated,
  onClose,
}: {
  mpn: string;
  result: SuggestedPriceResult;
  weightEstimated: boolean;
  onClose: () => void;
}) {
  const n = result.allPricesUsd.length;
  const steps: { label: string; value: string; detail?: string }[] = [
    {
      label: "Price pool",
      value: result.allPricesUsd.map((p, i) => `$${fmt(p)}${i === (n >= 2 ? 1 : 0) ? " ✓" : ""}`).join("  "),
      detail: n >= 2
        ? `2nd lowest selected (#2 of ${n} quotes sorted ascending)`
        : `Only 1 quote — used as base`,
    },
    {
      label: "Base price",
      value: `$${fmt(result.selectedPriceUsd)} / unit`,
      detail: result.webCapped
        ? `Web avg price (capped — lower than 2nd lowest supplier)`
        : n >= 2 ? `2nd lowest price` : `lowest (only) price`,
    },
    {
      label: "Shipping",
      value: `$${fmt(result.totalShippingUsd, 2)} total → $${fmt(result.logisticsUsd, 4)} / unit`,
      detail: weightEstimated
        ? `0.5 kg total (estimated — no weight data) × $11.20/kg + $50.00 fixed`
        : `${result.weightKg} kg × ${result.qty} units × $11.20/kg + $50.00 fixed`,
    },
    {
      label: "Landed USD",
      value: `$${fmt(result.landedUsd)} / unit`,
      detail: `$${fmt(result.selectedPriceUsd)} + $${fmt(result.logisticsUsd)}`,
    },
    {
      label: "Landed ILS",
      value: `₪${fmt(result.landedIls, 4)} / unit`,
      detail: `$${fmt(result.landedUsd)} × 3.15`,
    },
    {
      label: "Suggested price",
      value: `₪${result.suggestedNis.toFixed(2)} / unit`,
      detail: `₪${fmt(result.landedIls, 4)} × 1.80 = ₪${fmt(result.landedIls * 1.80, 4)} → rounded to ₪0.50`,
    },
    {
      label: "New customer (−10%)",
      value: `₪${result.newCustomerNis.toFixed(2)} / unit`,
      detail: `₪${result.suggestedNis.toFixed(2)} × 0.90`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-2xl border border-gray-200 p-5 max-w-md w-full mx-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-gray-800 text-sm">
            Price breakdown —{" "}
            <span className="font-mono text-blue-700">{mpn}</span>
          </h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-lg leading-none"
          >
            ✕
          </button>
        </div>

        <ol className="flex flex-col gap-3">
          {steps.map((step, i) => (
            <li key={i} className="flex flex-col gap-0.5">
              <div className="flex items-baseline gap-2">
                <span className="text-xs font-semibold text-gray-400 w-4 text-right shrink-0">
                  {i + 1}.
                </span>
                <span className="text-xs font-semibold text-gray-600 w-32 shrink-0">
                  {step.label}
                </span>
                <span className="text-xs font-mono font-bold text-gray-900">
                  {step.value}
                </span>
              </div>
              {step.detail && (
                <p className="text-xs text-gray-400 pl-[1.375rem]">{step.detail}</p>
              )}
            </li>
          ))}
        </ol>

        <div className="mt-4 pt-3 border-t flex justify-between items-center">
          <span className="text-xs text-gray-400">Excl. VAT · Rate: $1 = ₪3.15</span>
          <div className="flex flex-col items-end gap-0.5">
            <span className="text-sm font-bold text-emerald-700">
              ₪{result.newCustomerNis.toFixed(2)} <span className="text-xs font-normal text-gray-400">new cust.</span>
            </span>
            <span className="text-xs text-gray-500">
              Regular: ₪{result.suggestedNis.toFixed(2)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SuggestedPriceCell({
  mpn,
  qty,
  allQuotes,
  weightKg,
  enabled,
  mfg,
}: SuggestedPriceCellProps) {
  const [open, setOpen] = useState(false);

  // Module-level caches mean these calls won't duplicate requests already made by MarketIntelCell.
  const { data: dkData } = useDigiKey(enabled ? mpn : undefined, qty, mfg);
  const { data: wsData } = useWebSearch(enabled ? mpn : undefined, enabled);

  const unitPrices = allQuotes.map((q) => q.unitPriceUsd).filter((p) => p > 0);

  if (unitPrices.length === 0) {
    return (
      <div className="text-xs text-gray-300 text-center select-none">—</div>
    );
  }

  const effectiveWeight = weightKg ?? (0.5 / qty); // 0.5 kg default is total order weight
  const weightEstimated = weightKg == null;
  const dkRef = dkData?.bestPriceAtQty ?? dkData?.unitPrice;
  const webRef = wsData?.price;
  const webCount = wsData?.count;
  const result = calculateSuggestedPrice(unitPrices, effectiveWeight, qty, dkRef, webRef, webCount);

  if (!result) {
    return (
      <div className="text-xs text-gray-300 text-center select-none">—</div>
    );
  }

  return (
    <>
      <div
        className="flex flex-col gap-0.5 cursor-pointer group"
        onClick={() => setOpen(true)}
        title="Click for breakdown"
      >
        {/* New-customer price — primary */}
        <div className="flex items-baseline gap-1">
          <span className="text-sm font-bold text-emerald-700 group-hover:underline">
            ₪{result.newCustomerNis.toFixed(2)}
          </span>
          <span className="text-xs text-gray-400">/ unit</span>
        </div>

        {/* Regular price */}
        <div className="text-xs text-gray-500">
          Regular:{" "}
          <span className="font-medium">₪{result.suggestedNis.toFixed(2)}</span>
        </div>

        {/* Landed hint */}
        <div className="text-xs text-gray-400">
          ₪{result.landedIls.toFixed(2)} landed
        </div>
      </div>

      {open && (
        <BreakdownModal mpn={mpn} result={result} weightEstimated={weightEstimated} onClose={() => setOpen(false)} />
      )}
    </>
  );
}
