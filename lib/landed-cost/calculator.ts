import type { LandedCostInput, LandedCostBreakdown, DhlZoneRate } from "@/types";

/**
 * Core formula:
 * landedCost = unitPriceUsd + (totalShipping / qty) + (unitPriceUsd * dutyPercent / 100)
 */
export function calculateLandedCost(input: LandedCostInput): LandedCostBreakdown {
  const { unitPriceUsd, qty, totalShippingUsd, dutyPercent } = input;

  const shippingPerUnit = qty > 0 ? totalShippingUsd / qty : 0;
  const dutyAmount = unitPriceUsd * (dutyPercent / 100);
  const landedCost = unitPriceUsd + shippingPerUnit + dutyAmount;

  return {
    unitPriceUsd,
    shippingPerUnit,
    dutyAmount,
    landedCost: parseFloat(landedCost.toFixed(6)),
  };
}

/**
 * Look up DHL shipping rate from a stored pricelist.
 * Returns null if no matching bracket/zone found.
 */
export function lookupDhlRate(
  pricelist: DhlZoneRate[],
  weightKg: number,
  zone: string
): number | null {
  const sorted = [...pricelist].sort((a, b) => a.weightKg - b.weightKg);
  const bracket = sorted.find((row) => row.weightKg >= weightKg);
  if (!bracket) return null;
  return bracket.zones[zone] ?? null;
}
