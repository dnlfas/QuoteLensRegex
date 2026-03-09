"use client";

import { useRef, useState } from "react";
import ExcelJS from "exceljs";
import { Button } from "@/components/ui/Button";
import { saveSetting, useSetting } from "@/hooks/useSettings";
import { useToast } from "@/components/ui/Toast";
import { useT } from "@/hooks/useT";
import type { DhlZoneRate } from "@/types";

// ─── Parser ──────────────────────────────────────────────────────────────────

/** Extract a positive number from a cell value like "0.5", "0.5 kg", "0,5", "Up to 1 kg" */
function parseWeight(raw: string): number | null {
  // Replace European decimal comma, then find first float-like substring
  const normalized = raw.replace(",", ".");
  const match = normalized.match(/\d+(\.\d+)?/);
  if (!match) return null;
  const val = parseFloat(match[0]);
  return isNaN(val) || val <= 0 ? null : val;
}

/** Decide if a cell value looks like a DHL zone identifier */
function looksLikeZone(val: string): boolean {
  if (!val) return false;
  const v = val.trim().toLowerCase();
  // Numeric zones: "1", "2", "3" ... "9", "10"
  if (/^\d+$/.test(v)) return true;
  // "Zone 1", "Zone1", "Z1"
  if (/^zone?\s*\d+/i.test(v)) return true;
  // Region codes used by DHL: EU, AP, AM, ME, AF, RoW, etc.
  if (/^(eu|ap|am|me|af|row|pac|can|usa|dom|int)/i.test(v)) return true;
  return false;
}

/**
 * Auto-detect the header row (first row where ≥2 non-first cells look like zones)
 * and parse the weight/rate grid beneath it.
 *
 * Handles:
 *   - Title rows above the actual headers (skips them)
 *   - Weight values like "0.5", "0.5 kg", "0,5"
 *   - Rows that don't have a parseable weight (skipped automatically)
 */
function parseDhlRows(rows: string[][]): DhlZoneRate[] {
  if (rows.length < 2) throw new Error("Pricelist appears empty");

  // Step 1: find header row index
  let headerIdx = -1;
  for (let r = 0; r < Math.min(rows.length, 20); r++) {
    const row = rows[r];
    const zoneMatches = row.slice(1).filter((v) => looksLikeZone(String(v)));
    if (zoneMatches.length >= 2) {
      headerIdx = r;
      break;
    }
  }

  // Fallback: if no zone-header found, assume row 0 is the header
  if (headerIdx === -1) {
    headerIdx = 0;
  }

  const headerRow = rows[headerIdx].map(String);
  const zones = headerRow.slice(1).filter(Boolean);

  if (zones.length === 0) {
    throw new Error(
      "Could not find zone columns. Ensure the header row contains zone names (e.g. 1, 2, 3 or Zone 1, EU, AP)."
    );
  }

  // Step 2: parse data rows below the header
  const result: DhlZoneRate[] = [];
  for (let r = headerIdx + 1; r < rows.length; r++) {
    const row = rows[r];
    const weightKg = parseWeight(String(row[0] ?? ""));
    if (weightKg === null) continue; // skip title/blank rows

    const zoneRates: Record<string, number> = {};
    zones.forEach((zone, zi) => {
      const price = parseFloat(String(row[zi + 1] ?? "").replace(",", "."));
      if (!isNaN(price) && price > 0) zoneRates[zone] = price;
    });

    if (Object.keys(zoneRates).length > 0) {
      result.push({ weightKg, zones: zoneRates });
    }
  }

  // Deduplicate by weightKg: later entries (Goods) override earlier ones (Documents)
  const seen = new Map<number, DhlZoneRate>();
  for (const r of result) seen.set(r.weightKg, r);
  return [...seen.values()];
}

/**
 * Scan all sheet rows for a country→zone reference table.
 * Handles two common layouts:
 *   (A) zone in col 0, comma-separated country list in col 1+
 *   (B) country in col 0, zone code in col 1
 */
function parseCountryZoneFromSheets(
  allSheetRows: string[][][],
  knownZones: Set<string>
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const rows of allSheetRows) {
    for (const row of rows) {
      const c0 = (row[0] ?? "").trim();
      const c1 = (row[1] ?? "").trim();
      if (!c0 || !c1) continue;

      // Layout A: col0 = zone code, rest = countries
      if (knownZones.has(c0)) {
        const countryText = row.slice(1).join(" ");
        const countries = countryText.split(/[,;\/\n]+/).map((s) => s.trim()).filter((s) => s.length > 1);
        for (const country of countries) {
          if (!/^\d/.test(country)) map[country] = c0; // skip numeric-only values
        }
      }
      // Layout B: col0 = country, col1 = zone code
      else if (knownZones.has(c1) && c0.length > 1 && !/^\d/.test(c0)) {
        map[c0] = c1;
      }
    }
  }
  return map;
}

// ─── Template download ────────────────────────────────────────────────────────

function downloadTemplate() {
  const zones = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  const weights = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30];

  const header = ["Weight (kg)", ...zones].join(",");
  const rows = weights.map((w) => {
    // Placeholder rates that scale with weight and zone number
    const prices = zones.map((z) =>
      (10 + w * 2.5 + parseInt(z) * 3).toFixed(2)
    );
    return [w, ...prices].join(",");
  });

  const csv = [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "DHL-Pricelist-Template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Component ────────────────────────────────────────────────────────────────

interface ParseResult {
  rates: DhlZoneRate[];
  countryZoneMap: Record<string, string>;
}

interface ParsedPreview {
  zones: string[];
  rowCount: number;
  minWeight: number;
  maxWeight: number;
  data: DhlZoneRate[];
  countryZoneMap: Record<string, string>;
}

export function DhlPricelistUpload() {
  const t = useT();
  const { toast } = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const raw = useSetting("dhlPricelist");
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<ParsedPreview | null>(null);

  const stored: DhlZoneRate[] | null = raw
    ? (() => {
        try {
          return JSON.parse(raw) as DhlZoneRate[];
        } catch {
          return null;
        }
      })()
    : null;

  const storedSummary =
    stored && stored.length > 0
      ? {
          rowCount: stored.length,
          zones: Object.keys(stored[0].zones),
          minWeight: stored[0].weightKg,
          maxWeight: stored[stored.length - 1].weightKg,
        }
      : null;

  async function parseFile(file: File): Promise<ParseResult> {
    if (file.name.endsWith(".json")) {
      const text = await file.text();
      return { rates: JSON.parse(text) as DhlZoneRate[], countryZoneMap: {} };
    }

    if (file.name.endsWith(".pdf")) {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/extract-dhl", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "PDF extraction failed");
      return {
        rates: (json.rates as DhlZoneRate[]).sort((a, b) => a.weightKg - b.weightKg),
        countryZoneMap: (json.countryZoneMap as Record<string, string>) ?? {},
      };
    }

    // Excel / CSV — also scan all sheets for a country→zone reference table
    let rateRows: string[][] = [];
    const allSheetRows: string[][][] = [];

    if (file.name.endsWith(".csv")) {
      const text = await file.text();
      rateRows = text
        .split(/\r?\n/)
        .filter((l) => l.trim())
        .map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "").trim()));
      allSheetRows.push(rateRows);
    } else {
      const arrayBuffer = await file.arrayBuffer();
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(arrayBuffer);
      wb.worksheets.forEach((ws, idx) => {
        const rows: string[][] = [];
        ws.eachRow({ includeEmpty: false }, (row) => {
          const cells = (row.values as (ExcelJS.CellValue | null)[]).slice(1);
          rows.push(cells.map((c) => (c == null ? "" : String(c))));
        });
        if (idx === 0) rateRows = rows;
        allSheetRows.push(rows);
      });
    }

    const rates = parseDhlRows(rateRows);
    const knownZones = new Set(rates.length > 0 ? Object.keys(rates[0].zones) : []);
    const countryZoneMap = parseCountryZoneFromSheets(allSheetRows, knownZones);

    return { rates, countryZoneMap };
  }

  async function handleFile(file: File) {
    setSaving(true);
    setPreview(null);
    try {
      const { rates, countryZoneMap } = await parseFile(file);
      if (rates.length === 0) throw new Error("No rate brackets found after parsing.");

      const zones = Object.keys(rates[0].zones);
      setPreview({
        zones,
        rowCount: rates.length,
        minWeight: rates[0].weightKg,
        maxWeight: rates[rates.length - 1].weightKg,
        data: rates,
        countryZoneMap,
      });
    } catch (err) {
      console.error("[DhlPricelistUpload] parse failed:", err);
      toast(t.dhlUpload.parseError(String(err)), "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmSave() {
    if (!preview) return;
    setSaving(true);
    try {
      const saves: Promise<void>[] = [saveSetting("dhlPricelist", preview.data)];
      if (Object.keys(preview.countryZoneMap).length > 0) {
        saves.push(saveSetting("countryZoneMap", preview.countryZoneMap));
      }
      await Promise.all(saves);
      const mapCount = Object.keys(preview.countryZoneMap).length;
      toast(
        t.dhlUpload.savedBrackets(preview.rowCount) +
          (mapCount > 0 ? ` + ${mapCount} country mappings auto-detected.` : ""),
        "success"
      );
      setPreview(null);
    } catch (err) {
      toast(t.settings.saveFailed(String(err)), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Format guide */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-800">
        <p className="font-semibold mb-2">{t.dhlUpload.formatGuide}</p>
        <div className="overflow-x-auto">
          <table className="text-xs font-mono border-collapse">
            <tbody>
              <tr>
                <td className="border border-blue-300 px-2 py-1 bg-blue-100 font-bold">{t.dhlUpload.colWeight}</td>
                <td className="border border-blue-300 px-2 py-1 bg-blue-100 font-bold">Zone 1</td>
                <td className="border border-blue-300 px-2 py-1 bg-blue-100 font-bold">Zone 2</td>
                <td className="border border-blue-300 px-2 py-1 bg-blue-100 font-bold">Zone 3</td>
                <td className="border border-blue-300 px-2 py-1 text-blue-500">…</td>
              </tr>
              <tr>
                <td className="border border-blue-300 px-2 py-1">0.5</td>
                <td className="border border-blue-300 px-2 py-1">15.00</td>
                <td className="border border-blue-300 px-2 py-1">22.00</td>
                <td className="border border-blue-300 px-2 py-1">30.00</td>
                <td className="border border-blue-300 px-2 py-1 text-blue-400">…</td>
              </tr>
              <tr>
                <td className="border border-blue-300 px-2 py-1">1.0</td>
                <td className="border border-blue-300 px-2 py-1">18.00</td>
                <td className="border border-blue-300 px-2 py-1">26.00</td>
                <td className="border border-blue-300 px-2 py-1">35.00</td>
                <td className="border border-blue-300 px-2 py-1 text-blue-400">…</td>
              </tr>
            </tbody>
          </table>
        </div>
        <ul className="mt-2 space-y-0.5 text-xs text-blue-700 list-disc list-inside">
          <li>{t.dhlUpload.titleRowNote}</li>
          <li>{t.dhlUpload.weightNote}</li>
          <li>{t.dhlUpload.accepts}</li>
        </ul>
      </div>

      {/* Currently stored summary */}
      {storedSummary && !preview && (
        <div className="flex items-center justify-between text-sm bg-green-50 border border-green-200 rounded-lg px-4 py-3">
          <div className="flex items-center gap-2 text-green-700">
            <span className="text-green-500 font-bold">✓</span>
            <span>
              {t.dhlUpload.bracketsLoaded(storedSummary.rowCount, storedSummary.minWeight, storedSummary.maxWeight, storedSummary.zones.join(", "))}
            </span>
          </div>
          <Button
            variant="danger"
            size="sm"
            onClick={async () => {
              await saveSetting("dhlPricelist", []);
              toast(t.dhlUpload.cleared, "info");
            }}
          >
            {t.dhlUpload.clearBtn}
          </Button>
        </div>
      )}

      {/* Drop zone */}
      {!preview && (
        <div
          className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center cursor-pointer hover:border-blue-400 transition-colors"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (file) handleFile(file);
          }}
        >
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv,.json,.pdf"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
              // Reset so the same file can be re-uploaded
              e.target.value = "";
            }}
          />
          {saving ? (
            <div className="flex flex-col items-center gap-2">
              <svg className="h-8 w-8 text-blue-400 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
              </svg>
              <p className="text-blue-600 text-sm font-medium">{t.dhlUpload.parsing}</p>
              <p className="text-xs text-gray-400">PDF extraction may take ~30 seconds</p>
            </div>
          ) : (
            <>
              <svg className="h-10 w-10 mx-auto mb-2 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                  d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                />
              </svg>
              <p className="text-gray-600 text-sm font-medium">
                {t.dhlUpload.dropHint}
              </p>
              <p className="text-xs text-gray-400 mt-1">{t.dhlUpload.fileTypes}</p>
            </>
          )}
        </div>
      )}

      {/* Parse preview + confirm */}
      {preview && (
        <div className="flex flex-col gap-3 border rounded-xl p-4 bg-gray-50">
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-700">
              <span className="font-semibold text-green-700">✓ {t.dhlUpload.parsedOk}</span>
              {" — "}{t.dhlUpload.previewSummary(preview.rowCount, preview.minWeight, preview.maxWeight, preview.zones.join(", "))}
            </div>
          </div>

          {/* Mini preview table */}
          <div className="overflow-x-auto max-h-40 rounded border bg-white text-xs">
            <table className="w-full font-mono">
              <thead className="bg-gray-100 sticky top-0">
                <tr>
                  <th className="px-2 py-1 text-left text-gray-600">{t.dhlUpload.colWeight}</th>
                  {preview.zones.slice(0, 8).map((z) => (
                    <th key={z} className="px-2 py-1 text-right text-gray-600">
                      {z}
                    </th>
                  ))}
                  {preview.zones.length > 8 && (
                    <th className="px-2 py-1 text-gray-400">…</th>
                  )}
                </tr>
              </thead>
              <tbody>
                {preview.data.slice(0, 6).map((row, i) => (
                  <tr key={`${row.weightKg}-${i}`} className="border-t">
                    <td className="px-2 py-1 font-bold">{row.weightKg}</td>
                    {preview.zones.slice(0, 8).map((z) => (
                      <td key={z} className="px-2 py-1 text-right">
                        {row.zones[z] != null ? `$${row.zones[z].toFixed(2)}` : "—"}
                      </td>
                    ))}
                    {preview.zones.length > 8 && <td className="px-2 py-1 text-gray-400">…</td>}
                  </tr>
                ))}
                {preview.data.length > 6 && (
                  <tr>
                    <td colSpan={preview.zones.length + 1} className="px-2 py-1 text-center text-gray-400">
                      {t.dhlUpload.andMore(preview.data.length - 6)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Country→zone mapping preview */}
          {Object.keys(preview.countryZoneMap).length > 0 && (
            <div className="text-xs text-green-700 bg-green-50 border border-green-200 rounded-lg px-3 py-2">
              <span className="font-semibold">
                {Object.keys(preview.countryZoneMap).length} country mappings auto-detected:
              </span>{" "}
              {Object.entries(preview.countryZoneMap)
                .slice(0, 8)
                .map(([c, z]) => `${c} → ${z}`)
                .join(", ")}
              {Object.keys(preview.countryZoneMap).length > 8 && " …"}
            </div>
          )}

          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={() => setPreview(null)}>
              {t.common.cancel}
            </Button>
            <Button onClick={handleConfirmSave} loading={saving}>
              {t.dhlUpload.savePricelist}
            </Button>
          </div>
        </div>
      )}

      {/* Template download */}
      <div className="flex items-center gap-3 pt-1">
        <button
          onClick={downloadTemplate}
          className="text-xs text-blue-600 hover:underline flex items-center gap-1"
        >
          <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
            />
          </svg>
          {t.dhlUpload.downloadTemplate}
        </button>
        <span className="text-xs text-gray-400">
          {t.dhlUpload.templateNote}
        </span>
      </div>
    </div>
  );
}
