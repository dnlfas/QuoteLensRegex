"use client";

import { useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/lib/db/database";

interface SupplierSelectProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

export function SupplierSelect({
  value,
  onChange,
  placeholder = "Enter or select supplier name",
}: SupplierSelectProps) {
  const allQuotes = useLiveQuery(() => db.quotes.toArray(), []) ?? [];
  const [focused, setFocused] = useState(false);

  const knownSuppliers = useMemo(
    () => Array.from(new Set(allQuotes.map((q) => q.supplierName))).sort(),
    [allQuotes]
  );

  const suggestions = knownSuppliers.filter(
    (s) =>
      s.toLowerCase().includes(value.toLowerCase()) && s !== value
  );

  return (
    <div className="relative">
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        placeholder={placeholder}
        className="block w-full rounded-md border border-gray-300 px-3 py-2 text-sm
          focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {focused && suggestions.length > 0 && (
        <ul className="absolute z-20 mt-1 w-full bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
          {suggestions.map((s) => (
            <li key={s}>
              <button
                type="button"
                className="w-full text-left px-3 py-2 text-sm hover:bg-blue-50 transition-colors"
                onClick={() => onChange(s)}
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
