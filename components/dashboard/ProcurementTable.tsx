"use client";

import { useState } from "react";
import Link from "next/link";
import { useRequiredParts } from "@/hooks/useRequiredParts";
import { useExport } from "@/hooks/useExport";
import { Button } from "@/components/ui/Button";
import { FilterSidebar } from "./FilterSidebar";
import { PartRow } from "./PartRow";
import { useT } from "@/hooks/useT";
import type { FilterState } from "@/types";

const DEFAULT_FILTERS: FilterState = {
  conditions: ["New", "Refurbished", "Unknown"],
  maxLeadTimeDays: null,
  maxLandedCost: null,
  minLandedCost: null,
  supplierSearch: "",
};

export function ProcurementTable() {
  const t = useT();
  const parts = useRequiredParts() ?? [];
  const { exportAll, exporting } = useExport();
  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  const [nexarEnabled, setNexarEnabled] = useState(false);
  const [search, setSearch] = useState("");

  const filteredParts = search
    ? parts.filter(
        (p) =>
          p.mpn.toLowerCase().includes(search.toLowerCase()) ||
          p.mfg.toLowerCase().includes(search.toLowerCase())
      )
    : parts;

  if (parts.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-24 gap-4 text-center">
        <svg
          className="h-16 w-16 text-gray-300"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1}
            d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2"
          />
        </svg>
        <div>
          <p className="text-lg font-semibold text-gray-600">{t.dashboard.noPartsTitle}</p>
          <p className="text-sm text-gray-400 mt-1">
            {t.dashboard.noPartsSubtitle}
          </p>
        </div>
        <div className="flex gap-3">
          <Link href="/parts">
            <Button variant="secondary">{t.dashboard.manageParts}</Button>
          </Link>
          <Link href="/import">
            <Button>{t.dashboard.importQuote}</Button>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-6">
      {/* Sidebar filters */}
      <FilterSidebar filters={filters} onChange={setFilters} />

      {/* Main content */}
      <div className="flex-1 flex flex-col gap-4 min-w-0">
        {/* Toolbar */}
        <div className="flex items-center gap-3 flex-wrap">
          <input
            type="search"
            placeholder={t.dashboard.searchPlaceholder}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex-1 min-w-48 rounded-md border border-gray-300 px-3 py-2 text-sm
              focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={nexarEnabled}
              onChange={(e) => setNexarEnabled(e.target.checked)}
              className="rounded border-gray-300 text-purple-600 focus:ring-purple-500"
            />
            {t.dashboard.showMarketIntel}
          </label>

          <Link href="/import">
            <Button variant="secondary">+ {t.dashboard.importQuote}</Button>
          </Link>

          <Button onClick={exportAll} loading={exporting} variant="secondary">
            {t.dashboard.exportExcel}
          </Button>
        </div>

        {/* Table */}
        <div className="overflow-x-auto rounded-xl border shadow-sm">
          <table className="w-full min-w-[900px]">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-start text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t.dashboard.colMpn}
                </th>
                <th className="px-4 py-3 text-end text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t.dashboard.colReqQty}
                </th>
                <th className="px-2 py-3 text-center text-xs font-semibold text-green-600 uppercase tracking-wide">
                  {t.dashboard.colBest1}
                </th>
                <th className="px-2 py-3 text-center text-xs font-semibold text-blue-600 uppercase tracking-wide">
                  {t.dashboard.colBest2}
                </th>
                <th className="px-2 py-3 text-center text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  {t.dashboard.colBest3}
                </th>
                <th className="px-2 py-3 text-center text-xs font-semibold text-purple-600 uppercase tracking-wide">
                  {t.dashboard.colMarketIntel}
                </th>
                <th className="px-2 py-3 text-center text-xs font-semibold text-emerald-600 uppercase tracking-wide whitespace-nowrap">
                  Sell Price ₪
                </th>
                <th className="px-3 py-3" />
              </tr>
            </thead>
            <tbody>
              {filteredParts.map((part) => (
                <PartRow
                  key={part.id}
                  part={part}
                  filters={filters}
                  nexarEnabled={nexarEnabled}
                />
              ))}
            </tbody>
          </table>

          {filteredParts.length === 0 && search && (
            <p className="text-center py-12 text-gray-400 text-sm">
              {t.dashboard.noPartsMatch(search)}
            </p>
          )}
        </div>

        <p className="text-xs text-gray-400">
          {t.dashboard.partCount(filteredParts.length, parts.length)}
        </p>
      </div>
    </div>
  );
}
