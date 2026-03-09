"use client";

import { useState } from "react";
import { useRequiredParts, deletePart } from "@/hooks/useRequiredParts";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { PartForm } from "./PartForm";
import { MasterImport } from "./MasterImport";
import { useToast } from "@/components/ui/Toast";
import { useT } from "@/hooks/useT";
import type { RequiredPart } from "@/types";

export function PartsTable() {
  const t = useT();
  const parts = useRequiredParts() ?? [];
  const { toast } = useToast();
  const [addOpen, setAddOpen] = useState(false);
  const [editPart, setEditPart] = useState<RequiredPart | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [search, setSearch] = useState("");

  const filtered = search
    ? parts.filter(
        (p) =>
          p.mpn.toLowerCase().includes(search.toLowerCase()) ||
          p.mfg.toLowerCase().includes(search.toLowerCase())
      )
    : parts;

  async function handleDelete(part: RequiredPart) {
    if (!confirm(`Delete ${part.mpn} and all its quotes?`)) return;
    await deletePart(part.id!);
    toast(`${part.mpn} ${t.common.delete}.`, "info");
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Toolbar */}
      <div className="flex items-center gap-3">
        <input
          type="search"
          placeholder={t.parts.searchPlaceholder}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="flex-1 rounded-md border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <Button
          variant="secondary"
          onClick={() => setImportOpen((o) => !o)}
        >
          {importOpen ? t.parts.hideImport : t.parts.showImport}
        </Button>
        <Button onClick={() => setAddOpen(true)}>+ {t.parts.addPart}</Button>
      </div>

      {/* Inline import panel */}
      {importOpen && (
        <div className="rounded-xl border bg-gray-50 p-4">
          <MasterImport onDone={() => setImportOpen(false)} />
        </div>
      )}

      {/* Table */}
      {parts.length === 0 && !importOpen ? (
        <div
          className="text-center py-16 text-gray-400 border-2 border-dashed rounded-xl cursor-pointer hover:border-blue-400 hover:text-blue-400 transition-colors"
          onClick={() => setImportOpen(true)}
        >
          <p className="text-lg font-medium">{t.parts.noPartsYet}</p>
          <p className="text-sm mt-1">{t.parts.noPartsHint}</p>
        </div>
      ) : parts.length > 0 ? (
        <div className="rounded-lg border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">{t.parts.colMpn}</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">{t.parts.colMfg}</th>
                <th className="px-4 py-3 text-right font-semibold text-gray-600">{t.parts.colQty}</th>
                <th className="px-4 py-3 text-left font-semibold text-gray-600">{t.parts.colDescription}</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {filtered.map((part) => (
                <tr key={part.id} className="border-t hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono font-medium text-blue-700">{part.mpn}</td>
                  <td className="px-4 py-3 text-gray-700">{part.mfg}</td>
                  <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                    {part.qty.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs truncate max-w-xs">
                    {part.description ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2 justify-end">
                      <Button size="sm" variant="ghost" onClick={() => setEditPart(part)}>
                        {t.common.edit}
                      </Button>
                      <Button size="sm" variant="danger" onClick={() => handleDelete(part)}>
                        {t.common.delete}
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 && search && (
            <p className="text-center py-8 text-gray-400 text-sm">
              {t.parts.noPartsMatch(search)}
            </p>
          )}
        </div>
      ) : null}

      <p className="text-xs text-gray-400">
        {t.parts.partCount(parts.length)}
      </p>

      {/* Add Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title={t.parts.addDialog}>
        <PartForm onSave={() => setAddOpen(false)} onCancel={() => setAddOpen(false)} />
      </Modal>

      {/* Edit Modal */}
      <Modal open={editPart !== null} onClose={() => setEditPart(null)} title={t.parts.editDialog}>
        {editPart && (
          <PartForm
            initial={editPart}
            onSave={() => setEditPart(null)}
            onCancel={() => setEditPart(null)}
          />
        )}
      </Modal>
    </div>
  );
}
