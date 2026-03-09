"use client";

import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { addPart, updatePart } from "@/hooks/useRequiredParts";
import { useT } from "@/hooks/useT";
import type { RequiredPart } from "@/types";

interface PartFormProps {
  initial?: RequiredPart;
  onSave?: () => void;
  onCancel?: () => void;
}

export function PartForm({ initial, onSave, onCancel }: PartFormProps) {
  const t = useT();
  const [mpn, setMpn] = useState(initial?.mpn ?? "");
  const [mfg, setMfg] = useState(initial?.mfg ?? "");
  const [qty, setQty] = useState(String(initial?.qty ?? ""));
  const [desc, setDesc] = useState(initial?.description ?? "");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function validate() {
    const e: Record<string, string> = {};
    if (!mpn.trim()) e.mpn = "MPN is required";
    if (!mfg.trim()) e.mfg = "Manufacturer is required";
    const n = parseInt(qty);
    if (isNaN(n) || n <= 0) e.qty = "Required quantity must be a positive integer";
    return e;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    setSaving(true);
    try {
      const data = {
        mpn: mpn.trim().toUpperCase(),
        mfg: mfg.trim(),
        qty: parseInt(qty),
        description: desc.trim() || undefined,
      };

      if (initial?.id != null) {
        await updatePart(initial.id, data);
      } else {
        await addPart(data);
      }
      onSave?.();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <Input
        label={t.partForm.mpnLabel}
        value={mpn}
        onChange={(e) => setMpn(e.target.value)}
        error={errors.mpn}
        placeholder={t.partForm.mpnPlaceholder}
        autoFocus
      />
      <Input
        label={t.partForm.mfgLabel}
        value={mfg}
        onChange={(e) => setMfg(e.target.value)}
        error={errors.mfg}
        placeholder={t.partForm.mfgPlaceholder}
      />
      <Input
        label={t.partForm.qtyLabel}
        type="number"
        min={1}
        value={qty}
        onChange={(e) => setQty(e.target.value)}
        error={errors.qty}
        placeholder="100"
      />
      <Input
        label={t.partForm.descLabel}
        value={desc}
        onChange={(e) => setDesc(e.target.value)}
        placeholder={t.partForm.descPlaceholder}
      />
      <div className="flex gap-3 justify-end pt-2">
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel}>
            {t.common.cancel}
          </Button>
        )}
        <Button type="submit" loading={saving}>
          {initial ? t.partForm.saveChanges : t.partForm.addPart}
        </Button>
      </div>
    </form>
  );
}
