"use client";

import { Sidebar } from "./Sidebar";
import { ToastProvider } from "@/components/ui/Toast";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { useQLSync } from "@/hooks/useQLSync";
import { useSupplierNormalization } from "@/hooks/useSupplierNormalization";

function SyncRunner() {
  useQLSync();
  useSupplierNormalization();
  return null;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <LanguageProvider>
      <ToastProvider>
        <SyncRunner />
        <div className="flex min-h-screen bg-gray-50">
          <Sidebar />
          <main className="flex-1 overflow-auto">
            <div className="p-8">{children}</div>
          </main>
        </div>
      </ToastProvider>
    </LanguageProvider>
  );
}
