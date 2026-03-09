"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useProjects } from "@/hooks/useProjects";
import { useT } from "@/hooks/useT";
import { db, saveProject, loadProject, clearAllData, upsertSetting } from "@/lib/db/database";
import { useSetting } from "@/hooks/useSettings";
import type { Project } from "@/types";


const STORAGE_KEY = "ql_activeProjectId";

function readActiveId(): number | null {
  if (typeof window === "undefined") return null;
  const v = localStorage.getItem(STORAGE_KEY);
  return v ? parseInt(v, 10) : null;
}

function writeActiveId(id: number | null) {
  if (id === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, String(id));
}

export function ProjectBar() {
  const t = useT();
  const { toast } = useToast();
  const projects = useProjects();

  const storedCustomer = useSetting("customerName");
  const [localCustomer, setLocalCustomer] = useState("");

  useEffect(() => {
    if (storedCustomer !== undefined) setLocalCustomer(storedCustomer);
  }, [storedCustomer]);

  const [activeId, setActiveId] = useState<number | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [openOpen, setOpenOpen] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [saveName, setSaveName] = useState("");
  const [saving, setSaving] = useState(false);

  // Hydrate from localStorage on mount
  useEffect(() => {
    setActiveId(readActiveId());
  }, []);

  const activeName = activeId != null
    ? (projects.find((p) => p.id === activeId)?.name ?? null)
    : null;

  function openSaveModal() {
    setSaveName(activeName ?? "");
    setSaveOpen(true);
  }

  async function handleSave() {
    const name = saveName.trim();
    if (!name) return;
    setSaving(true);
    try {
      const id = await saveProject(name, localCustomer.trim(), activeId ?? undefined);
      setActiveId(id);
      writeActiveId(id);
      setSaveOpen(false);
      toast(t.projects.saved, "success");
    } catch {
      toast(t.projects.saveFailed, "error");
    } finally {
      setSaving(false);
    }
  }

  async function handleLoad(project: Project) {
    try {
      await loadProject(project.id!);
      setActiveId(project.id!);
      writeActiveId(project.id!);
      setOpenOpen(false);
      toast(t.projects.loaded(project.name), "success");
    } catch {
      toast(t.projects.loadFailed, "error");
    }
  }

  async function handleNew() {
    await clearAllData();
    await upsertSetting("customerName", "");
    setActiveId(null);
    writeActiveId(null);
    setConfirmNew(false);
    toast(t.projects.newStarted, "info");
  }

  async function handleDelete(project: Project, e: React.MouseEvent) {
    e.stopPropagation();
    await db.projects.delete(project.id!);
    if (project.id === activeId) {
      setActiveId(null);
      writeActiveId(null);
    }
    toast(t.projects.deleted(project.name), "info");
  }

  return (
    <>
      <div className="flex items-center gap-3 px-4 py-2.5 bg-white border border-gray-200 rounded-xl shadow-sm">
        {/* Folder icon + active name */}
        <div className="flex items-center gap-2 flex-1 min-w-0">
          <svg
            className="h-4 w-4 text-gray-400 shrink-0"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M3 7a2 2 0 012-2h3.586a1 1 0 01.707.293l1.414 1.414A1 1 0 0012.414 7H19a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"
            />
          </svg>
          <span className="text-sm font-medium text-gray-700 truncate">
            {activeName ?? (
              <span className="text-gray-400 font-normal italic">{t.projects.unsaved}</span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-xs text-gray-400 whitespace-nowrap">Customer:</span>
          <input
            className="border border-gray-200 rounded px-2 py-1 text-sm w-36 focus:outline-none focus:ring-1 focus:ring-blue-400"
            placeholder="(optional)"
            value={localCustomer}
            onChange={(e) => setLocalCustomer(e.target.value)}
            onBlur={() => upsertSetting("customerName", localCustomer.trim())}
            onKeyDown={(e) => e.key === "Enter" && upsertSetting("customerName", localCustomer.trim())}
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" variant="secondary" onClick={openSaveModal}>
            {t.projects.save}
          </Button>
          <Button size="sm" variant="secondary" onClick={() => setOpenOpen(true)}>
            {t.projects.open}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setConfirmNew(true)}>
            {t.projects.new}
          </Button>
        </div>
      </div>

      {/* ── Save modal ── */}
      <Modal
        open={saveOpen}
        onClose={() => setSaveOpen(false)}
        title={t.projects.saveTitle}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSaveOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              onClick={handleSave}
              loading={saving}
              disabled={!saveName.trim()}
            >
              {t.projects.save}
            </Button>
          </>
        }
      >
        <input
          autoFocus
          className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          placeholder={t.projects.namePlaceholder}
          value={saveName}
          onChange={(e) => setSaveName(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && handleSave()}
        />
        {activeName && (
          <p className="text-xs text-gray-400 mt-2">
            {t.projects.overwriteWarning(activeName)}
          </p>
        )}
      </Modal>

      {/* ── Open (projects list) modal ── */}
      <Modal
        open={openOpen}
        onClose={() => setOpenOpen(false)}
        title={t.projects.openTitle}
        size="md"
      >
        {projects.length === 0 ? (
          <p className="text-sm text-gray-400 text-center py-8">
            {t.projects.noProjects}
          </p>
        ) : (
          <div className="flex flex-col gap-2 max-h-[60vh] overflow-y-auto pr-1">
            {projects.map((p) => (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                className="flex items-center gap-3 p-3 rounded-lg border border-gray-200 hover:bg-blue-50 hover:border-blue-300 transition-colors cursor-pointer group"
                onClick={() => handleLoad(p)}
                onKeyDown={(e) => e.key === "Enter" && handleLoad(p)}
              >
                <svg
                  className="h-5 w-5 text-gray-400 shrink-0"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M3 7a2 2 0 012-2h3.586a1 1 0 01.707.293l1.414 1.414A1 1 0 0012.414 7H19a2 2 0 012 2v10a2 2 0 01-2 2H5a2 2 0 01-2-2V7z"
                  />
                </svg>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-gray-800 truncate">
                    {p.name}
                  </div>
                  <div className="text-xs text-gray-400">
                    {t.projects.partsCount(p.partsCount)} ·{" "}
                    {t.projects.quotesCount(p.quotesCount)} ·{" "}
                    {new Date(p.updatedAt).toLocaleDateString()}
                  </div>
                </div>
                {p.id === activeId && (
                  <span className="text-xs text-blue-600 font-medium shrink-0">
                    {t.common.active}
                  </span>
                )}
                <button
                  className="opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-500 transition-all p-1 rounded shrink-0"
                  onClick={(e) => handleDelete(p, e)}
                  title={t.projects.deleteProject}
                >
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                    />
                  </svg>
                </button>
              </div>
            ))}
          </div>
        )}
      </Modal>

      {/* ── Confirm New modal ── */}
      <Modal
        open={confirmNew}
        onClose={() => setConfirmNew(false)}
        title={t.projects.newSessionTitle}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmNew(false)}>
              {t.common.cancel}
            </Button>
            <Button variant="danger" onClick={handleNew}>
              {t.projects.clearAndNew}
            </Button>
          </>
        }
      >
        <p className="text-sm text-gray-600">
          {t.projects.newSessionWarning}
        </p>
      </Modal>
    </>
  );
}
