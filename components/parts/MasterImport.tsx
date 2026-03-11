"use client";

import { useRef, useState } from "react";
import ExcelJS from "exceljs";
import { Button } from "@/components/ui/Button";
import { bulkImportParts, upsertParts } from "@/hooks/useRequiredParts";
import { useToast } from "@/components/ui/Toast";
import { useT } from "@/hooks/useT";
import type { RequiredPart } from "@/types";

const MPN_HEADERS = ["mpn", "part number", "part no", "part#", "pn"];
const MFG_HEADERS = ["mfg", "manufacturer", "brand", "make"];
const QTY_HEADERS = ["qty", "quantity", "required qty", "req qty", "need"];
const DESC_HEADERS = ["description", "desc", "name", "part description"];

function findCol(headers: string[], candidates: string[]): number {
  return headers.findIndex((h) =>
    candidates.some((c) => h.toLowerCase().trim().includes(c))
  );
}

interface ParsedPart extends Omit<RequiredPart, "id"> {}

export function MasterImport({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"upload" | "paste">("upload");
  const [updateMode, setUpdateMode] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [preview, setPreview] = useState<ParsedPart[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { toast } = useToast();

  async function handleFile(file: File) {
    setError(null);
    setPreview(null);

    try {
      const wb = new ExcelJS.Workbook();
      if (file.name.endsWith(".csv")) {
        const text = await file.text();
        const rows: string[][] = text
          .split(/\r?\n/)
          .map((l) => l.split(",").map((c) => c.replace(/^"|"$/g, "").trim()));
        processRows(rows);
        return;
      }

      const arrayBuffer = await file.arrayBuffer();
      await wb.xlsx.load(arrayBuffer);
      const ws = wb.worksheets[0];
      if (!ws) { setError(t.masterImport.tableEmpty); return; }

      const rows: string[][] = [];
      ws.eachRow({ includeEmpty: true }, (row) => {
        const cells = (row.values as (ExcelJS.CellValue | null)[]).slice(1);
        rows.push(cells.map((c) => (c == null ? "" : String(c))));
      });

      processRows(rows);
    } catch (err) {
      setError(t.masterImport.importFailed(String(err)));
    }
  }

  function parseHtmlTable(html: string): string[][] | null {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const table = doc.querySelector("table");
    if (!table) return null;
    const rows: string[][] = [];
    table.querySelectorAll("tr").forEach((tr) => {
      const cells: string[] = [];
      tr.querySelectorAll("td, th").forEach((td) => {
        cells.push((td as HTMLElement).innerText?.trim() ?? td.textContent?.trim() ?? "");
      });
      if (cells.some((c) => c)) rows.push(cells);
    });
    return rows.length > 1 ? rows : null;
  }

  function handlePasteEvent(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const html = e.clipboardData.getData("text/html");
    if (html) {
      const rows = parseHtmlTable(html);
      if (rows) {
        e.preventDefault();
        const tsv = rows.map((r) => r.join("\t")).join("\n");
        setPasteText(tsv);
        setError(null);
        processRows(rows);
        return;
      }
    }
    // Plain text (Excel TSV / CSV) — let it land in the textarea normally
  }

  function handleParse() {
    setError(null);
    setPreview(null);
    if (!pasteText.trim()) { setError(t.masterImport.tableEmpty); return; }

    const lines = pasteText.split(/\r?\n/).filter((l) => l.trim());
    const hasTabs = lines[0]?.includes("\t");
    const rows: string[][] = lines.map((l) =>
      hasTabs
        ? l.split("\t").map((c) => c.trim())
        : l.split(",").map((c) => c.replace(/^"|"$/g, "").trim())
    );

    processRows(rows);
  }

  function processRows(rows: string[][]) {
    if (rows.length < 2) { setError(t.masterImport.tableEmpty); return; }

    let headerRowIdx = 0;
    let mpnCol = -1;
    for (let i = 0; i < Math.min(rows.length, 10); i++) {
      mpnCol = findCol(rows[i].map(String), MPN_HEADERS);
      if (mpnCol !== -1) { headerRowIdx = i; break; }
    }

    if (mpnCol === -1) {
      setError(t.masterImport.noMpnColumn);
      return;
    }

    const headers = rows[headerRowIdx].map(String);
    const mfgCol = findCol(headers, MFG_HEADERS);
    const qtyCol = findCol(headers, QTY_HEADERS);
    const descCol = findCol(headers, DESC_HEADERS);

    const parts: ParsedPart[] = [];
    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];
      const mpn = String(row[mpnCol] ?? "").trim().toUpperCase();
      if (!mpn) continue;

      const mfg = mfgCol !== -1 ? String(row[mfgCol] ?? "").trim() : "Unknown";
      const rawQty = qtyCol !== -1 ? parseInt(String(row[qtyCol])) : 1;
      const qty = isNaN(rawQty) || rawQty <= 0 ? 1 : rawQty;
      const description =
        descCol !== -1 ? String(row[descCol] ?? "").trim() || undefined : undefined;

      parts.push({ mpn, mfg, qty, description });
    }

    if (parts.length === 0) { setError(t.masterImport.noValidParts); return; }
    setPreview(parts);
  }

  async function handleImport() {
    if (!preview) return;
    setSaving(true);
    try {
      if (updateMode) {
        const { updated, added } = await upsertParts(preview);
        toast(`Updated ${updated}, added ${added} part${added !== 1 ? "s" : ""}`, "success");
      } else {
        await bulkImportParts(preview);
        toast(t.masterImport.importSuccess(preview.length), "success");
      }
      setPreview(null);
      setPasteText("");
      onDone?.();
    } catch (err) {
      toast(t.masterImport.importFailed(String(err)), "error");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-gray-600">
        {t.masterImport.autoDetect}
      </p>

      {/* Mode toggle */}
      <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg border text-sm">
        <button
          onClick={() => setUpdateMode(false)}
          className={`px-3 py-1.5 rounded font-medium transition-colors ${
            !updateMode ? "bg-blue-600 text-white" : "text-gray-500 hover:text-gray-700"
          }`}
        >
          Add new parts
        </button>
        <button
          onClick={() => setUpdateMode(true)}
          className={`px-3 py-1.5 rounded font-medium transition-colors ${
            updateMode ? "bg-blue-600 text-white" : "text-gray-500 hover:text-gray-700"
          }`}
        >
          Update existing
        </button>
        <span className="text-xs text-gray-400 ml-1">
          {updateMode
            ? "Matches by MPN — updates qty, mfg, description; adds new ones"
            : "Appends all rows as new parts"}
        </span>
      </div>

      {/* Tab switcher */}
      <div className="flex border-b text-sm">
        <button
          className={`px-4 py-2 font-medium transition-colors ${
            tab === "upload"
              ? "border-b-2 border-blue-600 text-blue-600"
              : "text-gray-500 hover:text-gray-700"
          }`}
          onClick={() => { setTab("upload"); setError(null); setPreview(null); }}
        >
          {t.masterImport.uploadTab}
        </button>
        <button
          className={`px-4 py-2 font-medium transition-colors ${
            tab === "paste"
              ? "border-b-2 border-blue-600 text-blue-600"
              : "text-gray-500 hover:text-gray-700"
          }`}
          onClick={() => { setTab("paste"); setError(null); setPreview(null); }}
        >
          {t.masterImport.pasteTab}
        </button>
      </div>

      {/* Upload panel */}
      {tab === "upload" && (
        <div
          className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center cursor-pointer hover:border-blue-400 transition-colors"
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
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFile(file);
            }}
          />
          <svg
            className="h-8 w-8 mx-auto mb-2 text-gray-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
            />
          </svg>
          <p className="text-sm text-gray-600">
            {t.masterImport.dropHint}
          </p>
        </div>
      )}

      {/* Paste panel */}
      {tab === "paste" && (
        <div className="flex flex-col gap-2">
          <p className="text-xs text-gray-500">
            {t.masterImport.pasteInstructions}
          </p>
          <textarea
            className="w-full h-48 rounded-lg border border-gray-300 p-3 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            placeholder={t.masterImport.pastePlaceholder}
            value={pasteText}
            onChange={(e) => { setPasteText(e.target.value); setPreview(null); setError(null); }}
            onPaste={handlePasteEvent}
          />
          <div className="flex justify-end">
            <Button onClick={handleParse} disabled={!pasteText.trim()}>
              {t.masterImport.parseBtn}
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p className="text-sm text-red-600 bg-red-50 rounded p-3">{error}</p>
      )}

      {preview && (
        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium text-gray-700">
            {t.masterImport.preview(preview.length)}
          </p>
          <div className="max-h-60 overflow-y-auto rounded border text-xs">
            <table className="w-full">
              <thead className="bg-gray-50 sticky top-0">
                <tr>
                  <th className="px-3 py-2 text-left font-medium text-gray-600">{t.masterImport.colMpn}</th>
                  <th className="px-3 py-2 text-left font-medium text-gray-600">{t.masterImport.colMfg}</th>
                  <th className="px-3 py-2 text-right font-medium text-gray-600">{t.masterImport.colQty}</th>
                  <th className="px-3 py-2 text-left font-medium text-gray-600">{t.masterImport.colDesc}</th>
                </tr>
              </thead>
              <tbody>
                {preview.slice(0, 50).map((p, i) => (
                  <tr key={i} className="border-t hover:bg-gray-50">
                    <td className="px-3 py-1.5 font-mono">{p.mpn}</td>
                    <td className="px-3 py-1.5">{p.mfg}</td>
                    <td className="px-3 py-1.5 text-right tabular-nums">{p.qty}</td>
                    <td className="px-3 py-1.5 text-gray-500 truncate max-w-xs">
                      {p.description}
                    </td>
                  </tr>
                ))}
                {preview.length > 50 && (
                  <tr>
                    <td colSpan={4} className="px-3 py-2 text-center text-gray-400">
                      {t.masterImport.andMore(preview.length - 50)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={() => setPreview(null)}>
              {t.common.cancel}
            </Button>
            <Button onClick={handleImport} loading={saving}>
              {t.masterImport.importBtn(preview.length)}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
