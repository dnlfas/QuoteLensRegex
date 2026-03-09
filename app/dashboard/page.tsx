"use client";

import { ProcurementTable } from "@/components/dashboard/ProcurementTable";
import { ProjectBar } from "@/components/projects/ProjectBar";
import { useT } from "@/hooks/useT";

export default function DashboardPage() {
  const t = useT();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.dashboard.title}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {t.dashboard.subtitle}
        </p>
      </div>
      <ProjectBar />
      <ProcurementTable />
    </div>
  );
}
