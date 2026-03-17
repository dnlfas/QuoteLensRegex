"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import { useFuzzyMatcher } from "@/hooks/useFuzzyMatch";
import { useRequiredParts, addPart } from "@/hooks/useRequiredParts";
import { computeLandedCost, isFreeShippingSupplier } from "@/hooks/useLandedCost";
import { bulkSaveQuotes } from "@/hooks/useQuotes";
import { toUsd } from "@/lib/currency/converter";
import { formatUsd } from "@/lib/utils/format";
import { useT } from "@/hooks/useT";
import { SupplierSelect } from "./SupplierSelect";
import type { ExtractionResult, PreviewRow, PartCondition, RequiredPart } from "@/types";

interface ExtractionPreviewProps {
  result: ExtractionResult;
  supplierName: string;
  onSaved: () => void;
  onDiscard: () => void;
  batchProgress?: { current: number; total: number; fileName: string };
}

export function ExtractionPreview({
  result,
  supplierName,
  onSaved,
  onDiscard,
  batchProgress,
}: ExtractionPreviewProps) {
  const t = useT();
  const { toast } = useToast();
  const fuzzyMatch = useFuzzyMatcher();
  const allParts = useRequiredParts() ?? [];
  const [editableSupplierName, setEditableSupplierName] = useState(supplierName);
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [computing, setComputing] = useState(true);
  const [creatingIdx, setCreatingIdx] = useState<number | null>(null);
  const [partWeights, setPartWeights] = useState<Map<string, number>>(new Map());

  useEffect(() => {
    // Capture allParts at effect time — consistent snapshot across all awaits,
    // and this effect re-runs when allParts loads from IndexedDB ([] → populated).
    const partsNow = allParts;

    async function buildRows() {
      setComputing(true);
      const built: PreviewRow[] = [];

      // Fetch part weights in parallel from Nexar (best-effort; fall back to default if unavailable)
      const uniqueMpns = [...new Set(result.items.map((i) => i.mpn))];
      const weightMap = new Map<string, number>();
      await Promise.allSettled(
        uniqueMpns.map(async (mpn) => {
          try {
            const resp = await fetch("/api/part-weight", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ mpn }),
            });
            const json = await resp.json();
            if (typeof json.weightKg === "number" && json.weightKg > 0) {
              weightMap.set(mpn, json.weightKg);
            }
          } catch { /* ignore */ }
        })
      );
      setPartWeights(new Map(weightMap));

      for (const item of result.items) {
        // Direct case-insensitive match takes priority over fuzzy
        const directMatch = partsNow.find(
          (p) => p.mpn.trim().toUpperCase() === item.mpn.trim().toUpperCase()
        );
        const match = directMatch
          ? { requiredPart: directMatch, score: 0, isExact: true }
          : fuzzyMatch(item.mpn);
        const unitPriceUsd = item.unitPrice != null ? toUsd(item.unitPrice, item.currency) : 0;
        // Fall back to required part qty when the quote didn't specify one,
        // so shipping is divided across the full order rather than per single unit.
        const qty = item.qty ?? match?.requiredPart?.qty ?? 1;

        const freeShipping = isFreeShippingSupplier(editableSupplierName);
        const breakdown = await computeLandedCost({
          unitPriceUsd,
          qty,
          weightKg: freeShipping ? undefined : weightMap.get(item.mpn),
          shippingOverride: freeShipping ? 0 : undefined,
          supplierCountry: result.supplierCountry,
        });

        const comments =
          match && !match.isExact
            ? `[Fuzzy match — supplier quoted: ${item.mpn}]`
            : item.comments ?? "";

        built.push({
          extracted: item,
          supplierName,
          matchedPart: match?.requiredPart ?? null,
          matchScore: match?.score ?? null,
          isExactMatch: match?.isExact ?? false,
          unitPriceUsd,
          landedCost: breakdown.landedCost,
          shippingPerUnit: breakdown.shippingPerUnit,
          dutyAmount: breakdown.dutyAmount,
          overrideCondition: item.condition,
          overrideDateCode: item.dateCode,
          overrideLeadTime: item.leadTime,
          overrideComments: comments,
          skip: item.unitPrice == null, // auto-skip items with no price (e.g. no stock)
        });
      }

      // Preserve user edits (condition, date code, etc.) when re-running
      // due to allParts loading after initial render.
      setRows((prev) =>
        built.map((newRow, i) => {
          const old = prev[i];
          if (!old) return newRow;
          return {
            ...newRow,
            overrideUnitPrice: old.overrideUnitPrice,
            unitPriceUsd: old.overrideUnitPrice != null
              ? toUsd(old.overrideUnitPrice, newRow.extracted.currency)
              : newRow.unitPriceUsd,
            overrideCondition: old.overrideCondition,
            overrideDateCode: old.overrideDateCode,
            overrideLeadTime: old.overrideLeadTime,
            overrideComments: old.overrideComments,
            skip: old.skip,
          };
        })
      );
      setComputing(false);
    }
    buildRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, supplierName, allParts]);

  function updateRow(idx: number, changes: Partial<PreviewRow>) {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, ...changes } : r)));
  }

  function handleSupplierNameChange(name: string) {
    setEditableSupplierName(name);
    setRows((prev) => prev.map((r) => ({ ...r, supplierName: name })));
  }

  async function handleOverridePrice(idx: number, raw: string) {
    const parsed = parseFloat(raw);
    const overrideUnitPrice = isNaN(parsed) || raw === "" ? undefined : parsed;
    const row = rows[idx];
    const currency = row.extracted.currency;
    const unitPriceUsd = overrideUnitPrice != null ? toUsd(overrideUnitPrice, currency) : 0;
    const qty = row.extracted.qty ?? row.matchedPart?.qty ?? 1;
    const freeShipping = isFreeShippingSupplier(editableSupplierName);
    const breakdown = await computeLandedCost({
      unitPriceUsd,
      qty,
      shippingOverride: freeShipping ? 0 : undefined,
      supplierCountry: result.supplierCountry,
    });
    updateRow(idx, {
      overrideUnitPrice,
      unitPriceUsd,
      landedCost: breakdown.landedCost,
      shippingPerUnit: breakdown.shippingPerUnit,
      dutyAmount: breakdown.dutyAmount,
      skip: overrideUnitPrice == null,
    });
  }

  function handleManualAssign(idx: number, partId: string) {
    if (partId === "") {
      updateRow(idx, { matchedPart: null, isExactMatch: false, matchScore: null });
      return;
    }
    const part = allParts.find((p) => String(p.id) === partId) ?? null;
    updateRow(idx, { matchedPart: part, isExactMatch: true, matchScore: 0 });
  }

  async function handleAddAsNew(idx: number) {
    const row = rows[idx];
    setCreatingIdx(idx);
    try {
      const newId = await addPart({
        mpn: row.extracted.mpn.toUpperCase(),
        mfg: row.extracted.mfg ?? "Unknown",
        qty: row.extracted.qty ?? 1,
      });
      const newPart: RequiredPart = {
        id: newId,
        mpn: row.extracted.mpn.toUpperCase(),
        mfg: row.extracted.mfg ?? "Unknown",
        qty: row.extracted.qty ?? 1,
      };
      // Also un-skip so the row counts toward "ready to save"
      updateRow(idx, { matchedPart: newPart, isExactMatch: true, matchScore: 0, skip: false });
      toast(t.preview.createdPart(newPart.mpn), "success");
    } catch (err) {
      toast(t.preview.createPartFailed(String(err)), "error");
    } finally {
      setCreatingIdx(null);
    }
  }

  async function handleSave() {
    const toSave = rows.filter((r) => !r.skip && r.matchedPart !== null);
    if (toSave.length === 0) {
      toast(t.preview.noMatchedRows, "error");
      return;
    }

    setSaving(true);
    try {
      await bulkSaveQuotes(
        toSave.map((r) => ({
          partId: r.matchedPart!.id!,
          supplierName: r.supplierName,
          mpn: r.matchedPart!.mpn,
          originalMpn: r.extracted.mpn,
          qty: r.extracted.qty ?? r.matchedPart!.qty ?? 1,
          unitPrice: r.overrideUnitPrice ?? r.extracted.unitPrice,
          currency: r.extracted.currency,
          unitPriceUsd: r.unitPriceUsd,
          condition: r.overrideCondition ?? r.extracted.condition,
          dateCode: r.overrideDateCode,
          leadTime: r.overrideLeadTime,
          comments: r.overrideComments,
          shippingCost: r.shippingPerUnit * (r.extracted.qty ?? r.matchedPart!.qty ?? 1),
          landedCost: r.landedCost,
          supplierCountry: result.supplierCountry,
          createdAt: Date.now(),
        }))
      );
      toast(t.preview.savedQuotes(toSave.length), "success");
      onSaved();
    } catch (err) {
      toast(t.preview.saveFailed(String(err)), "error");
    } finally {
      setSaving(false);
    }
  }

  if (computing) {
    return (
      <div className="flex items-center justify-center py-16 text-gray-400">
        <svg className="h-6 w-6 animate-spin mr-3" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
        </svg>
        {t.preview.matchingCosts}
      </div>
    );
  }

  const savedCount = rows.filter((r) => !r.skip && r.matchedPart !== null).length;
  const unmatchedCount = rows.filter((r) => !r.skip && r.matchedPart === null).length;

  return (
    <div className="flex flex-col gap-4">
      {batchProgress && (
        <div className="rounded-lg bg-blue-50 border border-blue-200 px-4 py-2.5 flex items-center gap-3">
          <div className="flex-1">
            <p className="text-xs font-medium text-blue-700">
              {t.preview.batchFile(batchProgress.current, batchProgress.total, batchProgress.fileName)}
            </p>
            <div className="mt-1.5 h-1.5 rounded-full bg-blue-100">
              <div
                className="h-1.5 rounded-full bg-blue-500 transition-all"
                style={{ width: `${(batchProgress.current / batchProgress.total) * 100}%` }}
              />
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center gap-4 flex-wrap">
        <h3 className="font-semibold text-gray-800 shrink-0">
          {t.preview.itemsExtracted(result.items.length)} {t.preview.from}
        </h3>
        <div className="w-56">
          <SupplierSelect
            value={editableSupplierName}
            onChange={handleSupplierNameChange}
            placeholder="Supplier name"
          />
        </div>
        <div className="flex gap-2 ml-auto">
          {unmatchedCount > 0 && (
            <Badge variant="amber">{t.preview.unmatched(unmatchedCount)}</Badge>
          )}
          <Badge variant="green">{t.preview.readyToSave(savedCount)}</Badge>
        </div>
      </div>

      {unmatchedCount > 0 && (
        <div className="rounded-lg bg-amber-50 border border-amber-200 px-4 py-3 text-sm text-amber-800">
          {allParts.length === 0
            ? t.preview.noPartsHint
            : t.preview.assignHint}
        </div>
      )}

      <div className="overflow-x-auto rounded-lg border max-h-[55vh] overflow-y-auto">
        <table className="w-full text-xs min-w-[900px]">
          <thead className="bg-gray-50 sticky top-0 z-10">
            <tr>
              <th className="px-2 py-2 text-left font-medium text-gray-500">{t.preview.colSkip}</th>
              <th className="px-2 py-2 text-left font-medium text-gray-500">{t.preview.colSupplierMpn}</th>
              <th className="px-2 py-2 text-left font-medium text-gray-500">{t.preview.colMatchedPart}</th>
              <th className="px-2 py-2 text-left font-medium text-gray-500">{t.preview.colStatus}</th>
              <th className="px-2 py-2 text-right font-medium text-gray-500">{t.preview.colUnitPrice}</th>
              <th className="px-2 py-2 text-right font-medium text-gray-500">{t.preview.colUsd}</th>
              <th className="px-2 py-2 text-right font-medium text-gray-500">{t.preview.colLandedCost}</th>
              <th className="px-2 py-2 text-left font-medium text-gray-500">{t.preview.colCondition}</th>
              <th className="px-2 py-2 text-left font-medium text-gray-500">{t.preview.colDateCode}</th>
              <th className="px-2 py-2 text-left font-medium text-gray-500">{t.preview.colLeadTime}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => (
              <tr
                key={idx}
                className={`border-t ${row.skip ? "opacity-40" : ""} ${
                  row.matchedPart === null && !row.skip
                    ? "bg-amber-50"
                    : "hover:bg-gray-50"
                }`}
              >
                <td className="px-2 py-1.5">
                  <input
                    type="checkbox"
                    checked={row.skip}
                    onChange={(e) => updateRow(idx, { skip: e.target.checked })}
                  />
                </td>
                <td className="px-2 py-1.5 font-mono text-gray-700">
                  {row.extracted.mpn}
                </td>
                <td className="px-2 py-1.5">
                  {row.matchedPart !== null ? (
                    <span className="font-mono font-medium text-blue-700">{row.matchedPart.mpn}</span>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <select
                        className="rounded border border-amber-300 bg-white px-1 py-0.5 text-xs text-gray-700 max-w-[130px]"
                        value=""
                        onChange={(e) => handleManualAssign(idx, e.target.value)}
                      >
                        <option value="">{t.preview.assign}</option>
                        {allParts.map((p) => (
                          <option key={p.id} value={String(p.id)}>{p.mpn}</option>
                        ))}
                      </select>
                      <button
                        className="text-xs text-blue-600 hover:underline whitespace-nowrap disabled:opacity-50"
                        disabled={creatingIdx === idx}
                        onClick={() => handleAddAsNew(idx)}
                      >
                        {creatingIdx === idx ? t.preview.adding : t.preview.addNew}
                      </button>
                    </div>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  {row.matchedPart === null ? (
                    <Badge variant="amber">{t.preview.statusUnmatched}</Badge>
                  ) : row.isExactMatch ? (
                    <Badge variant="green">{t.preview.statusExact}</Badge>
                  ) : (
                    <Badge variant="blue">
                      {t.preview.statusFuzzy(Math.round((1 - (row.matchScore ?? 1)) * 100))}
                    </Badge>
                  )}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {row.extracted.unitPrice == null ? (
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="enter price"
                      value={row.overrideUnitPrice ?? ""}
                      onChange={(e) => handleOverridePrice(idx, e.target.value)}
                      className="rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-xs w-24 text-right"
                    />
                  ) : row.extracted.currency !== "USD" ? (
                    `${row.extracted.currency} ${row.extracted.unitPrice}`
                  ) : (
                    `$${row.extracted.unitPrice}`
                  )}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums">
                  {formatUsd(row.unitPriceUsd)}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums font-semibold text-green-700">
                  {formatUsd(row.landedCost)}
                  {partWeights.get(row.extracted.mpn) != null && (
                    <div className="text-[10px] font-normal text-gray-400 tabular-nums">
                      {(partWeights.get(row.extracted.mpn)! * 1000).toFixed(1)}g
                    </div>
                  )}
                </td>
                <td className="px-2 py-1.5">
                  <select
                    value={row.overrideCondition ?? "Unknown"}
                    onChange={(e) =>
                      updateRow(idx, {
                        overrideCondition: e.target.value as PartCondition,
                      })
                    }
                    className="rounded border border-gray-200 px-1 py-0.5 text-xs"
                  >
                    <option value="New">{t.condition.New}</option>
                    <option value="Refurbished">{t.condition.Refurbished}</option>
                    <option value="Unknown">{t.condition.Unknown}</option>
                  </select>
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="text"
                    value={row.overrideDateCode ?? ""}
                    onChange={(e) =>
                      updateRow(idx, { overrideDateCode: e.target.value })
                    }
                    className="rounded border border-gray-200 px-1 py-0.5 text-xs w-20"
                    placeholder="e.g. 2347"
                  />
                </td>
                <td className="px-2 py-1.5">
                  <input
                    type="text"
                    value={row.overrideLeadTime ?? ""}
                    onChange={(e) =>
                      updateRow(idx, { overrideLeadTime: e.target.value })
                    }
                    className="rounded border border-gray-200 px-1 py-0.5 text-xs w-24"
                    placeholder="e.g. 8 weeks"
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between">
        <p className="text-xs text-gray-500">
          {t.preview.auditNote}
        </p>
        <div className="flex gap-3">
          <Button variant="secondary" onClick={onDiscard}>
            {t.common.discard}
          </Button>
          <Button onClick={handleSave} loading={saving} disabled={savedCount === 0}>
            {batchProgress && batchProgress.current < batchProgress.total
              ? t.preview.saveAndNext
              : t.preview.saveBtn(savedCount)}
          </Button>
        </div>
      </div>
    </div>
  );
}
