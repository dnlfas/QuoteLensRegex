"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { translations } from "@/lib/i18n/translations";

/** Returns the translation object for the current locale. */
export function useT() {
  const { locale } = useLanguage();
  return translations[locale];
}
