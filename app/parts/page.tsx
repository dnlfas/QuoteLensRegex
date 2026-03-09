"use client";

import { PartsTable } from "@/components/parts/PartsTable";
import { useT } from "@/hooks/useT";

export default function PartsPage() {
  const t = useT();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.parts.pageTitle}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {t.parts.pageSubtitle}
        </p>
      </div>
      <PartsTable />
    </div>
  );
}
