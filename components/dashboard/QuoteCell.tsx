"use client";

import { useState } from "react";
import { ConditionBadge } from "./ConditionBadge";
import { CurrencyDisplay } from "@/components/ui/CurrencyDisplay";
import { deleteQuote } from "@/hooks/useQuotes";
import { useToast } from "@/components/ui/Toast";
import { useT } from "@/hooks/useT";
import type { Quote } from "@/types";

interface QuoteCellProps {
  quote: Quote;
  rank: 1 | 2 | 3;
}

const rankStyles = {
  1: "border-green-300 bg-green-50 shadow-green-100",
  2: "border-blue-200 bg-blue-50 shadow-blue-100",
  3: "border-gray-200 bg-white shadow-gray-100",
};

const rankBadgeStyles = {
  1: "bg-green-600 text-white",
  2: "bg-blue-600 text-white",
  3: "bg-gray-400 text-white",
};

export function QuoteCell({ quote, rank }: QuoteCellProps) {
  const t = useT();
  const { toast } = useToast();
  const [hovered, setHovered] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function handleDelete() {
    await deleteQuote(quote.id!);
    toast(t.quoteCell.removeQuote, "info");
  }

  return (
    <div
      className={`
        relative rounded-xl border-2 p-3 shadow-sm transition-all
        ${rankStyles[rank]}
        ${hovered ? "shadow-md" : ""}
      `}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => { setHovered(false); setConfirmDelete(false); }}
    >
      {/* Rank badge */}
      <span
        className={`
          absolute -top-2 -left-2 w-5 h-5 rounded-full text-xs flex items-center
          justify-center font-bold shadow
          ${rankBadgeStyles[rank]}
        `}
      >
        {rank}
      </span>

      {/* Delete button */}
      {hovered && (
        <div className="absolute -top-2 -right-2">
          {confirmDelete ? (
            <div className="flex gap-1">
              <button
                className="bg-red-600 text-white text-xs rounded-full px-2 py-0.5 shadow"
                onClick={handleDelete}
              >
                {t.common.yes}
              </button>
              <button
                className="bg-gray-400 text-white text-xs rounded-full px-2 py-0.5 shadow"
                onClick={() => setConfirmDelete(false)}
              >
                {t.common.no}
              </button>
            </div>
          ) : (
            <button
              className="bg-gray-600 text-white text-xs rounded-full w-5 h-5 flex items-center justify-center shadow hover:bg-red-600 transition-colors"
              onClick={() => setConfirmDelete(true)}
              title={t.quoteCell.removeQuote}
            >
              ✕
            </button>
          )}
        </div>
      )}

      {/* Supplier name */}
      <div className="text-xs font-semibold text-gray-500 truncate mb-1">
        {quote.supplierName}
      </div>

      {/* Unit price — primary number */}
      <div className="flex items-baseline gap-1 mb-0.5">
        <CurrencyDisplay value={quote.unitPriceUsd} size="lg" className="text-gray-900" />
        {quote.currency !== "USD" && (
          <span className="text-xs text-gray-400">
            ({quote.currency} {quote.unitPrice})
          </span>
        )}
      </div>

      {/* Landed cost */}
      {quote.landedCost > quote.unitPriceUsd && (
        <div className="text-[11px] text-gray-400 mb-1">
          landed ${quote.landedCost.toFixed(4)}
        </div>
      )}

      {/* Condition badge */}
      <ConditionBadge condition={quote.condition} />

      {/* Tooltip details on hover */}
      {hovered && (
        <div className="mt-2 pt-2 border-t border-gray-200 flex flex-col gap-0.5 text-xs text-gray-500">
          {quote.dateCode && (
            <span>
              {t.quoteCell.dc}: <span className="text-gray-700 font-medium">{quote.dateCode}</span>
            </span>
          )}
          {quote.leadTime && (
            <span>
              {t.quoteCell.lead}: <span className="text-gray-700">{quote.leadTime}</span>
            </span>
          )}
          {quote.qty > 1 && (
            <span>
              {t.quoteCell.qtyBreak}: <span className="text-gray-700">{quote.qty.toLocaleString()}</span>
            </span>
          )}
          {quote.comments && (
            <span className="text-amber-600 text-xs mt-0.5 break-words">
              {quote.comments}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
