"use client";

import { ProcurementTable } from "@/components/dashboard/ProcurementTable";
import { ProjectBar } from "@/components/projects/ProjectBar";
import { useT } from "@/hooks/useT";

export default function DashboardPage() {
  const t = useT();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          {t.dashboard.title} <span className="text-base font-normal text-blue-600">Regex</span>
        </h1>
        <p className="text-sm text-gray-500 mt-1">{t.dashboard.subtitle}</p>
      </div>
      <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        <strong>No API keys required.</strong> Extraction uses regex column detection — works with Excel, CSV, PDF, MSG, and EML.
        DigiKey &amp; Mouser market lookup disabled. Nexar (optional free tier) still works if configured.
      </div>
      <ProjectBar />
      <ProcurementTable />
    </div>
  );
}
