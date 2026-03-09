import type { Currency } from "@/types";

/**
 * Approximate static exchange rates (base: USD).
 * Updated: March 2026. Surface a warning in Settings if rates feel stale.
 */
export const EXCHANGE_RATES: Record<Currency, number> = {
  USD: 1.0,
  EUR: 1.09,
  GBP: 1.29,
  CNY: 0.138,
  JPY: 0.0067,
  HKD: 0.128,
};

export function toUsd(amount: number, currency: Currency): number {
  const rate = EXCHANGE_RATES[currency] ?? 1.0;
  return parseFloat((amount * rate).toFixed(6));
}

export function formatCurrencySymbol(currency: Currency): string {
  const symbols: Record<Currency, string> = {
    USD: "$",
    EUR: "€",
    GBP: "£",
    CNY: "¥",
    JPY: "¥",
    HKD: "HK$",
  };
  return symbols[currency] ?? currency;
}
