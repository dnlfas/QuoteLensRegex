"use client";

import { QuoteImportPanel } from "@/components/import/QuoteImportPanel";
import { useT } from "@/hooks/useT";

export default function ImportPage() {
  const t = useT();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.import.title}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {t.import.subtitle}
        </p>
      </div>
      <QuoteImportPanel />
    </div>
  );
}
