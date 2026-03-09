"use client";

import { useLanguage } from "@/contexts/LanguageContext";

export function LanguageSwitcher() {
  const { locale, setLocale } = useLanguage();

  return (
    <button
      onClick={() => setLocale(locale === "en" ? "he" : "en")}
      className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-white transition-colors px-2 py-1 rounded hover:bg-slate-700"
      title={locale === "en" ? "Switch to Hebrew" : "עבור לאנגלית"}
    >
      <span className="text-base leading-none">{locale === "en" ? "🇮🇱" : "🇬🇧"}</span>
      <span>{locale === "en" ? "עברית" : "English"}</span>
    </button>
  );
}
