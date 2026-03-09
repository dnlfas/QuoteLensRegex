"use client";

import { useState, useEffect } from "react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useSetting, saveSetting } from "@/hooks/useSettings";
import { useToast } from "@/components/ui/Toast";
import { useT } from "@/hooks/useT";

export function DutySettings() {
  const t = useT();
  const { toast } = useToast();
  const rawDuty = useSetting("defaultDutyPercent");
  const rawShipping = useSetting("defaultShippingUsd");
  const rawZone = useSetting("defaultDhlZone");
  const rawWeight = useSetting("defaultWeightKg");
  const rawCountryZoneMap = useSetting("countryZoneMap");

  const [duty, setDuty] = useState("");
  const [shipping, setShipping] = useState("");
  const [zone, setZone] = useState("");
  const [weight, setWeight] = useState("");
  /** Editable text: one "Country=Zone" entry per line, e.g. "China=B\nTaiwan=B" */
  const [countryZoneText, setCountryZoneText] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (rawDuty) setDuty(JSON.parse(rawDuty));
  }, [rawDuty]);

  useEffect(() => {
    if (rawShipping) setShipping(JSON.parse(rawShipping));
  }, [rawShipping]);

  useEffect(() => {
    if (rawZone) setZone(JSON.parse(rawZone));
  }, [rawZone]);

  useEffect(() => {
    if (rawWeight) setWeight(JSON.parse(rawWeight));
  }, [rawWeight]);

  useEffect(() => {
    if (rawCountryZoneMap) {
      try {
        const map = JSON.parse(rawCountryZoneMap) as Record<string, string>;
        setCountryZoneText(
          Object.entries(map)
            .map(([k, v]) => `${k}=${v}`)
            .join("\n")
        );
      } catch { /* ignore */ }
    }
  }, [rawCountryZoneMap]);

  /** Parse "Country=Zone" lines into a Record<string, string> */
  function parseCountryZoneText(text: string): Record<string, string> {
    const map: Record<string, string> = {};
    for (const line of text.split(/\r?\n/)) {
      const [k, v] = line.split("=").map((s) => s.trim());
      if (k && v) map[k] = v;
    }
    return map;
  }

  async function handleSave() {
    setSaving(true);
    try {
      await Promise.all([
        saveSetting("defaultDutyPercent", parseFloat(duty) || 0),
        saveSetting("defaultShippingUsd", parseFloat(shipping) || 0),
        saveSetting("defaultDhlZone", zone || "1"),
        saveSetting("defaultWeightKg", parseFloat(weight) || 0.1),
        saveSetting("countryZoneMap", parseCountryZoneText(countryZoneText)),
      ]);
      toast(t.settings.settingsSaved, "success");
    } catch (err) {
      toast(t.settings.saveFailed(String(err)), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-4">
        <Input
          label={t.settings.dutyLabel}
          type="number"
          min={0}
          max={100}
          step={0.1}
          value={duty}
          onChange={(e) => setDuty(e.target.value)}
          placeholder={t.settings.dutyPlaceholder}
          hint={t.settings.dutyHint}
        />
        <Input
          label={t.settings.shippingLabel}
          type="number"
          min={0}
          step={0.01}
          value={shipping}
          onChange={(e) => setShipping(e.target.value)}
          placeholder={t.settings.shippingPlaceholder}
          hint={t.settings.shippingHint}
        />
        <Input
          label={t.settings.dhlZoneLabel}
          value={zone}
          onChange={(e) => setZone(e.target.value)}
          placeholder={t.settings.dhlZonePlaceholder}
          hint={t.settings.dhlZoneHint}
        />
        <Input
          label={t.settings.weightLabel}
          type="number"
          min={0.01}
          step={0.01}
          value={weight}
          onChange={(e) => setWeight(e.target.value)}
          placeholder={t.settings.weightPlaceholder}
          hint={t.settings.weightHint}
        />
      </div>

      {/* Country → DHL Zone mapping */}
      <div className="flex flex-col gap-1.5">
        <label className="text-sm font-medium text-gray-700">
          Country → DHL Zone mapping
        </label>
        <textarea
          className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          rows={4}
          value={countryZoneText}
          onChange={(e) => setCountryZoneText(e.target.value)}
          placeholder={"China=B\nTaiwan=B\nGermany=A\nUSA=C"}
          spellCheck={false}
        />
        <p className="text-xs text-gray-400">
          One entry per line: <span className="font-mono">Country=Zone</span>. Country is matched case-insensitively against the supplier country detected from the email. Zone must match a column in your DHL pricelist.
        </p>
      </div>

      <div className="flex justify-end">
        <Button onClick={handleSave} loading={saving}>
          {t.settings.saveSettings}
        </Button>
      </div>
    </div>
  );
}
