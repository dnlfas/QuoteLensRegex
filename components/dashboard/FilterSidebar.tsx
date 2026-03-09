"use client";

import { useT } from "@/hooks/useT";
import type { FilterState, PartCondition } from "@/types";

interface FilterSidebarProps {
  filters: FilterState;
  onChange: (filters: FilterState) => void;
}

const CONDITIONS: PartCondition[] = ["New", "Refurbished", "Unknown"];

export function FilterSidebar({ filters, onChange }: FilterSidebarProps) {
  const t = useT();

  const conditionLabels: Record<PartCondition, string> = {
    New: t.filters.conditionNew,
    Refurbished: t.filters.conditionRefurb,
    Unknown: t.filters.conditionUnknown,
  };

  function toggleCondition(c: PartCondition) {
    const current = filters.conditions;
    const next = current.includes(c)
      ? current.filter((x) => x !== c)
      : [...current, c];
    onChange({ ...filters, conditions: next });
  }

  return (
    <div className="w-56 shrink-0 flex flex-col gap-6">
      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          {t.filters.condition}
        </h3>
        <div className="flex flex-col gap-2">
          {CONDITIONS.map((c) => (
            <label key={c} className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={filters.conditions.includes(c)}
                onChange={() => toggleCondition(c)}
                className="rounded border-gray-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-sm text-gray-700">{conditionLabels[c]}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          {t.filters.maxLeadTime}
        </h3>
        <div className="flex flex-col gap-1">
          <input
            type="number"
            min={0}
            placeholder={t.filters.daysPlaceholder}
            value={filters.maxLeadTimeDays ?? ""}
            onChange={(e) =>
              onChange({
                ...filters,
                maxLeadTimeDays: e.target.value
                  ? parseInt(e.target.value)
                  : null,
              })
            }
            className="rounded-md border border-gray-300 px-3 py-2 text-sm
              focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <span className="text-xs text-gray-400">{t.filters.noLimit}</span>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          {t.filters.landedCostRange}
        </h3>
        <div className="flex flex-col gap-2">
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">{t.filters.min}</label>
            <input
              type="number"
              min={0}
              step={0.01}
              placeholder="0.00"
              value={filters.minLandedCost ?? ""}
              onChange={(e) =>
                onChange({
                  ...filters,
                  minLandedCost: e.target.value
                    ? parseFloat(e.target.value)
                    : null,
                })
              }
              className="rounded-md border border-gray-300 px-3 py-2 text-sm
                focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-xs text-gray-500">{t.filters.max}</label>
            <input
              type="number"
              min={0}
              step={0.01}
              placeholder={t.filters.noLimit}
              value={filters.maxLandedCost ?? ""}
              onChange={(e) =>
                onChange({
                  ...filters,
                  maxLandedCost: e.target.value
                    ? parseFloat(e.target.value)
                    : null,
                })
              }
              className="rounded-md border border-gray-300 px-3 py-2 text-sm
                focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
          {t.filters.supplier}
        </h3>
        <input
          type="text"
          placeholder={t.filters.supplierPlaceholder}
          value={filters.supplierSearch}
          onChange={(e) =>
            onChange({ ...filters, supplierSearch: e.target.value })
          }
          className="w-full rounded-md border border-gray-300 px-3 py-2 text-sm
            focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {(filters.conditions.length < 3 ||
        filters.maxLeadTimeDays !== null ||
        filters.maxLandedCost !== null ||
        filters.minLandedCost !== null ||
        filters.supplierSearch) && (
        <button
          className="text-xs text-blue-600 hover:underline text-left"
          onClick={() =>
            onChange({
              conditions: ["New", "Refurbished", "Unknown"],
              maxLeadTimeDays: null,
              maxLandedCost: null,
              minLandedCost: null,
              supplierSearch: "",
            })
          }
        >
          {t.filters.clearAll}
        </button>
      )}
    </div>
  );
}
