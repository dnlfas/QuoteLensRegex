"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { SupplierSelect } from "./SupplierSelect";
import { ExtractionPreview } from "./ExtractionPreview";
import { useToast } from "@/components/ui/Toast";
import { useT } from "@/hooks/useT";
import type { ExtractionResult } from "@/types";

type Tab = "paste" | "file";

export function QuoteImportPanel() {
  const t = useT();
  const { toast } = useToast();
  const [tab, setTab] = useState<Tab>("paste");
  const [supplierName, setSupplierName] = useState("");
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<ExtractionResult | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const [emailDragOver, setEmailDragOver] = useState(false);

  // Batch file queue
  const [fileQueue, setFileQueue] = useState<File[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);

  const panelRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef({
    handleFiles: (_files: File[]) => {},
    extractText: (_s: string) => {},
    setTab,
    setEmailDragOver,
    toast: (_msg: string, _type?: string) => {},
    pasteDetected: "",
  });

  async function extract(formData: FormData) {
    setLoading(true);
    try {
      const res = await fetch("/api/extract-quote", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Unknown error");
      const extracted = json as ExtractionResult;
      if (extracted.items.length === 0) {
        toast(t.import.noItemsFound, "error");
        return;
      }
      if (!supplierName && extracted.supplierName) {
        setSupplierName(extracted.supplierName);
      }
      setResult(extracted);
    } catch (err) {
      toast(t.import.extractFailed(String(err)), "error");
    } finally {
      setLoading(false);
    }
  }

  function handlePasteExtract() {
    if (!text.trim()) { toast(t.import.pasteFirst, "error"); return; }
    const fd = new FormData();
    fd.append("text", text);
    extract(fd);
  }

  function handleFiles(files: File[]) {
    if (files.length === 0) return;
    setFileQueue(files);
    setQueueIndex(0);
    setSupplierName("");
    const fd = new FormData();
    fd.append("file", files[0]);
    extract(fd);
  }

  actionsRef.current = {
    handleFiles,
    extractText: (content: string) => {
      setText(content);
      setTab("paste");
      const fd = new FormData();
      fd.append("text", content);
      extract(fd);
    },
    setTab,
    setEmailDragOver,
    toast,
    pasteDetected: t.import.pasteDetected,
  };

  useEffect(() => {
    const el = panelRef.current;

    function onDragOver(e: DragEvent) {
      e.preventDefault();
      if (el && e.target instanceof Node && el.contains(e.target)) {
        actionsRef.current.setEmailDragOver(true);
      } else {
        actionsRef.current.setEmailDragOver(false);
      }
    }

    function onDragLeave(e: DragEvent) {
      if (!e.relatedTarget) actionsRef.current.setEmailDragOver(false);
    }

    function onDrop(e: DragEvent) {
      e.preventDefault();
      const { handleFiles, extractText, setTab, setEmailDragOver } = actionsRef.current;
      setEmailDragOver(false);

      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) {
        setTab("file");
        handleFiles(files);
        return;
      }

      const content = (
        e.dataTransfer?.getData("text/plain") ||
        e.dataTransfer?.getData("text/html") || ""
      ).trim();
      if (content) extractText(content);
    }

    function onPaste(e: ClipboardEvent) {
      const target = e.target as HTMLElement;
      if (target.tagName === "TEXTAREA" || target.tagName === "INPUT") return;
      const content = (
        e.clipboardData?.getData("text/plain") ||
        e.clipboardData?.getData("text/html") || ""
      ).trim();
      if (!content) return;
      e.preventDefault();
      actionsRef.current.toast(actionsRef.current.pasteDetected, "info");
      actionsRef.current.extractText(content);
    }

    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Batch queue: advance to next file after saving ──────────────────────────
  function onSaved() {
    setResult(null);
    setSupplierName("");
    const nextIndex = queueIndex + 1;
    if (nextIndex < fileQueue.length) {
      setQueueIndex(nextIndex);
      const fd = new FormData();
      fd.append("file", fileQueue[nextIndex]);
      extract(fd);
    } else {
      if (fileQueue.length > 1) toast(t.preview.allSaved(fileQueue.length), "success");
      setFileQueue([]);
      setQueueIndex(0);
      setText("");
    }
  }

  if (result) {
    const batchProgress = fileQueue.length > 1
      ? { current: queueIndex + 1, total: fileQueue.length, fileName: fileQueue[queueIndex]?.name ?? "" }
      : undefined;
    return (
      <ExtractionPreview
        result={result}
        supplierName={supplierName || result.supplierName || "Unknown Supplier"}
        onSaved={onSaved}
        onDiscard={() => {
          setResult(null);
          setFileQueue([]);
          setQueueIndex(0);
        }}
        batchProgress={batchProgress}
      />
    );
  }

  return (
    <div ref={panelRef} className="flex flex-col gap-6 max-w-3xl mx-auto relative">
      {emailDragOver && (
        <div className="absolute inset-0 z-20 rounded-2xl border-2 border-amber-400 bg-amber-50/95 backdrop-blur-sm flex flex-col items-center justify-center gap-3 pointer-events-none">
          <svg className="h-12 w-12 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <p className="text-base font-semibold text-amber-800">{t.import.emailDragHint}</p>
          <p className="text-sm text-amber-600 font-mono">{t.import.emailDragSub}</p>
        </div>
      )}
      <div>
        <h2 className="text-xl font-semibold text-gray-900">{t.import.title}</h2>
        <p className="text-sm text-gray-500 mt-1">{t.import.subtitle}</p>
      </div>

      {/* Supplier Name */}
      <div className="flex flex-col gap-1">
        <label className="text-sm font-medium text-gray-700">{t.import.supplierName}</label>
        <SupplierSelect value={supplierName} onChange={setSupplierName} placeholder={t.import.supplierPlaceholder} />
        <p className="text-xs text-gray-400">{t.import.supplierHint}</p>
      </div>

      {/* Tabs */}
      <div className="border rounded-xl overflow-hidden">
        <div className="flex border-b">
          {(["paste", "file"] as Tab[]).map((tabOption) => (
            <button key={tabOption} onClick={() => setTab(tabOption)}
              className={`flex-1 px-4 py-3 text-sm font-medium transition-colors ${
                tab === tabOption
                  ? "bg-white text-blue-600 border-b-2 border-blue-600"
                  : "bg-gray-50 text-gray-600 hover:text-gray-800"
              }`}
            >
              {tabOption === "paste" ? t.import.pasteTab : t.import.fileTab}
            </button>
          ))}
        </div>

        <div className="p-4">
          {tab === "paste" ? (
            <div className="flex flex-col gap-3">
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder={t.import.pastePlaceholder}
                rows={12}
                className="w-full rounded-lg border border-gray-300 px-4 py-3 text-sm
                  font-mono resize-y focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <Button onClick={handlePasteExtract} loading={loading} disabled={!loading && !text.trim()}>
                {loading ? t.import.extracting : t.import.extractBtn}
              </Button>
            </div>
          ) : (
            <div
              className={`border-2 border-dashed rounded-xl p-12 text-center cursor-pointer transition-colors
                ${dragOver ? "border-blue-400 bg-blue-50" : "border-gray-300 hover:border-blue-400"}`}
              onClick={() => fileRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setDragOver(false);
                const files = Array.from(e.dataTransfer.files);
                if (files.length > 0) handleFiles(files);
              }}
            >
              <input
                ref={fileRef}
                type="file"
                multiple
                accept=".txt,.csv,.eml,.msg,.html,.htm,.pdf,.xlsx,.xls"
                className="hidden"
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  if (files.length > 0) handleFiles(files);
                  e.target.value = "";
                }}
              />
              {loading ? (
                <div className="flex items-center justify-center gap-3 text-blue-600">
                  <svg className="h-6 w-6 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  <span>
                    {fileQueue.length > 1
                      ? `${t.import.extracting} (${queueIndex + 1}/${fileQueue.length})`
                      : t.import.extracting}
                  </span>
                </div>
              ) : (
                <>
                  <svg className="h-12 w-12 mx-auto mb-3 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
                      d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                    />
                  </svg>
                  <p className="text-gray-600 font-medium">{t.import.dropHint}</p>
                  <p className="text-xs text-gray-400 mt-1">{t.import.filesSupported}</p>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      <p className="text-xs text-gray-400 text-center">
        Outlook email: open it → Ctrl+A → Ctrl+C → Ctrl+V anywhere on this page
      </p>
    </div>
  );
}
