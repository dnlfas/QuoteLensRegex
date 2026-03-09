"use client";

import { useState } from "react";
import { useBestQuotesForPart, useQuotesForPart, deleteQuote } from "@/hooks/useQuotes";
import { QuoteCell } from "./QuoteCell";
import { MarketIntelCell } from "./MarketIntelCell";
import { SuggestedPriceCell } from "./SuggestedPriceCell";
import { ConditionBadge } from "./ConditionBadge";
import { CurrencyDisplay } from "@/components/ui/CurrencyDisplay";
import { parseLeadTimeDays } from "@/lib/utils/format";
import { useT } from "@/hooks/useT";
import type { FilterState, Quote, RequiredPart } from "@/types";

interface PartRowProps {
  part: RequiredPart;
  filters: FilterState;
  nexarEnabled: boolean;
}

function passesFilter(quote: Quote, filters: FilterState): boolean {
  if (!filters.conditions.includes(quote.condition)) return false;

  if (filters.maxLeadTimeDays !== null) {
    const days = parseLeadTimeDays(quote.leadTime);
    if (days !== null && days > filters.maxLeadTimeDays) return false;
  }

  if (filters.minLandedCost !== null && quote.landedCost < filters.minLandedCost)
    return false;
  if (filters.maxLandedCost !== null && quote.landedCost > filters.maxLandedCost)
    return false;

  if (
    filters.supplierSearch &&
    !quote.supplierName.toLowerCase().includes(filters.supplierSearch.toLowerCase())
  )
    return false;

  return true;
}

export function PartRow({ part, filters, nexarEnabled }: PartRowProps) {
  const t = useT();
  const allQuotes = useQuotesForPart(part.id) ?? [];
  const bestQuotes = useBestQuotesForPart(part.id) ?? [];
  const [expanded, setExpanded] = useState(false);

  // Apply filters to the best 3 slots
  const filteredBest = bestQuotes.filter((q) => passesFilter(q, filters));

  // For the expanded view, apply filters to all quotes
  const filteredAll = allQuotes.filter((q) => passesFilter(q, filters));

  // Pad to 3 slots
  const slots: (Quote | null)[] = [
    filteredBest[0] ?? null,
    filteredBest[1] ?? null,
    filteredBest[2] ?? null,
  ];

  const hasAnyQuotes = allQuotes.length > 0;

  return (
    <>
      <tr
        className="border-t hover:bg-gray-50/50 cursor-pointer"
        onClick={() => setExpanded(!expanded)}
      >
        {/* MPN */}
        <td className="px-4 py-4 align-top">
          <div className="flex flex-col gap-0.5">
            <span className="font-mono font-semibold text-blue-700 text-sm">
              {part.mpn}
            </span>
            <span className="text-xs text-gray-500">{part.mfg}</span>
            {part.weightKg != null && (
              <span className="text-xs text-gray-400 tabular-nums">
                {part.weightKg < 1
                  ? `${(part.weightKg * 1000).toFixed(0)} g`
                  : `${part.weightKg.toFixed(2)} kg`}
              </span>
            )}
            {part.datasheetUrl && (
              <a
                href={part.datasheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs text-blue-500 hover:underline"
              >
                Datasheet
              </a>
            )}
          </div>
        </td>

        {/* Required Qty */}
        <td className="px-4 py-4 align-top text-end tabular-nums text-sm font-medium text-gray-700">
          {part.qty.toLocaleString()}
        </td>

        {/* 3 Quote Cells */}
        {slots.map((quote, i) => (
          <td
            key={i}
            className="px-2 py-2 align-top w-48"
            onClick={(e) => e.stopPropagation()}
          >
            {quote ? (
              <QuoteCell quote={quote} rank={(i + 1) as 1 | 2 | 3} />
            ) : (
              <div className="h-full min-h-[80px] rounded-xl border-2 border-dashed border-gray-200 flex items-center justify-center text-xs text-gray-300">
                {hasAnyQuotes ? t.partRow.filtered : t.partRow.noQuote}
              </div>
            )}
          </td>
        ))}

        {/* Market Intel */}
        <td
          className="px-2 py-2 align-top w-44"
          onClick={(e) => e.stopPropagation()}
        >
          <MarketIntelCell mpn={part.mpn} qty={part.qty} enabled={nexarEnabled} />
        </td>

        {/* Suggested Selling Price */}
        <td
          className="px-2 py-2 align-top w-36"
          onClick={(e) => e.stopPropagation()}
        >
          <SuggestedPriceCell
            mpn={part.mpn}
            qty={part.qty}
            allQuotes={allQuotes}
            weightKg={part.weightKg}
            enabled={nexarEnabled}
          />
        </td>

        {/* Expand toggle */}
        <td className="px-3 py-4 align-top text-xs text-gray-400 select-none">
          {allQuotes.length > 0 && (
            <div className="flex items-center gap-1 whitespace-nowrap">
              <span>{t.partRow.quoteCount(allQuotes.length)}</span>
              <svg
                className={`h-4 w-4 transition-transform ${expanded ? "rotate-180" : ""}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>
          )}
        </td>
      </tr>

      {/* Expanded: all quotes */}
      {expanded && filteredAll.length > 0 && (
        <tr className="bg-gray-50 border-t">
          <td colSpan={8} className="px-4 py-3">
            <div className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">
              {t.partRow.allQuotesFor} {part.mpn}
            </div>
            <div className="overflow-x-auto rounded border bg-white">
              <table className="w-full text-xs">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="px-3 py-2 text-start font-medium text-gray-500">{t.partRow.colSupplier}</th>
                    <th className="px-3 py-2 text-end font-medium text-gray-500">{t.partRow.colUnit}</th>
                    <th className="px-3 py-2 text-end font-medium text-gray-500">{t.partRow.colLanded}</th>
                    <th className="px-3 py-2 text-start font-medium text-gray-500">{t.partRow.colCondition}</th>
                    <th className="px-3 py-2 text-start font-medium text-gray-500">{t.partRow.colDateCode}</th>
                    <th className="px-3 py-2 text-start font-medium text-gray-500">{t.partRow.colLeadTime}</th>
                    <th className="px-3 py-2 text-start font-medium text-gray-500">{t.partRow.colComments}</th>
                    <th className="px-3 py-2" />
                  </tr>
                </thead>
                <tbody>
                  {filteredAll.map((q) => (
                    <tr key={q.id} className="border-t hover:bg-gray-50">
                      <td className="px-3 py-2 font-medium">{q.supplierName}</td>
                      <td className="px-3 py-2 text-end tabular-nums">
                        <CurrencyDisplay value={q.unitPriceUsd} size="sm" />
                      </td>
                      <td className="px-3 py-2 text-end tabular-nums font-semibold text-green-700">
                        <CurrencyDisplay value={q.landedCost} size="sm" />
                      </td>
                      <td className="px-3 py-2">
                        <ConditionBadge condition={q.condition} />
                      </td>
                      <td className="px-3 py-2 text-gray-600">{q.dateCode ?? "—"}</td>
                      <td className="px-3 py-2 text-gray-600">{q.leadTime ?? "—"}</td>
                      <td className="px-3 py-2 text-gray-500 max-w-xs truncate">
                        {q.comments ?? "—"}
                      </td>
                      <td className="px-3 py-2">
                        <button
                          className="text-red-400 hover:text-red-600 transition-colors"
                          onClick={() => deleteQuote(q.id!)}
                          title={t.partRow.deleteQuote}
                        >
                          ✕
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
