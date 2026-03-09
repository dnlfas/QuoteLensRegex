"use client";

import { DutySettings } from "@/components/settings/DutySettings";
import { DhlPricelistUpload } from "@/components/settings/DhlPricelistUpload";
import { ResetDataButton } from "@/components/settings/ResetDataButton";
import { RecalcLandedCostButton } from "@/components/settings/RecalcLandedCostButton";
import { useT } from "@/hooks/useT";

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="bg-white rounded-xl border shadow-sm">
      <div className="px-6 py-5 border-b">
        <h2 className="text-base font-semibold text-gray-900">{title}</h2>
        {description && (
          <p className="text-sm text-gray-500 mt-0.5">{description}</p>
        )}
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  );
}

export default function SettingsPage() {
  const t = useT();
  return (
    <div className="flex flex-col gap-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">{t.settings.pageTitle}</h1>
        <p className="text-sm text-gray-500 mt-1">
          {t.settings.pageSubtitle}
        </p>
      </div>

      <Section
        title={t.settings.landedCostSection}
        description={t.settings.landedCostNote}
      >
        <DutySettings />
        <div className="mt-4 pt-4 border-t">
          <RecalcLandedCostButton />
        </div>
      </Section>

      <Section
        title={t.settings.dhlSection}
        description={t.settings.dhlNote}
      >
        <DhlPricelistUpload />
      </Section>

      <Section title={t.settings.exchangeSection} description={t.settings.exchangeNote}>
        <div className="grid grid-cols-3 gap-3 text-sm">
          {[
            ["EUR → USD", "× 1.09"],
            ["GBP → USD", "× 1.29"],
            ["CNY → USD", "× 0.138"],
            ["JPY → USD", "× 0.0067"],
            ["HKD → USD", "× 0.128"],
          ].map(([label, rate]) => (
            <div
              key={label}
              className="flex items-center justify-between bg-gray-50 rounded-lg px-3 py-2 border"
            >
              <span className="text-gray-600 font-medium">{label}</span>
              <span className="text-gray-900 font-mono">{rate}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-gray-400 mt-3">
          {t.settings.exchangeDate}
        </p>
      </Section>

      <Section title={t.settings.dataSection} description={t.settings.dataNote}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-gray-600">
            {t.settings.dataNote2}
          </p>
          <div className="flex gap-3">
            <ResetDataButton />
          </div>
        </div>
      </Section>
    </div>
  );
}
