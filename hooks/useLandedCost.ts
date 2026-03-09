"use client";

import { calculateLandedCost, lookupDhlRate } from "@/lib/landed-cost/calculator";
import { readSetting } from "@/hooks/useSettings";
import type { DhlZoneRate, LandedCostBreakdown } from "@/types";

/** Suppliers that offer free shipping — no DHL cost should be applied to their quotes. */
const FREE_SHIPPING_SUPPLIERS = ["digikey", "digi-key", "mouser", "arrow", "element14", "farnell"];

export function isFreeShippingSupplier(name: string): boolean {
  const lower = name.toLowerCase();
  return FREE_SHIPPING_SUPPLIERS.some((s) => lower.includes(s));
}

export interface LandedCostParams {
  unitPriceUsd: number;
  qty: number;
  weightKg?: number;
  zone?: string;
  supplierCountry?: string;
  dutyPercentOverride?: number;
  shippingOverride?: number;
}

/**
 * Resolve DHL zone for a supplier country using the countryZoneMap setting.
 * Map format stored as JSON: {"china": "B", "taiwan": "B", "germany": "A"}
 * Matching is case-insensitive substring (e.g. "china" matches "China" or "PRC").
 */
function resolveZone(
  supplierCountry: string | undefined,
  countryZoneMap: Record<string, string> | undefined,
  defaultZone: string
): string {
  if (supplierCountry && countryZoneMap) {
    const lower = supplierCountry.toLowerCase();
    for (const [country, zone] of Object.entries(countryZoneMap)) {
      if (lower.includes(country.toLowerCase())) return zone;
    }
  }
  return defaultZone;
}

/**
 * Compute landed cost, resolving shipping from DHL pricelist or global default.
 * Call this during quote import/save.
 */
export async function computeLandedCost(
  params: LandedCostParams
): Promise<LandedCostBreakdown> {
  const defaultDutyStr = await readSetting<string>("defaultDutyPercent");
  const defaultShippingStr = await readSetting<string>("defaultShippingUsd");
  const dhlPricelist = await readSetting<DhlZoneRate[]>("dhlPricelist");
  const defaultZone = (await readSetting<string>("defaultDhlZone")) ?? "1";
  const defaultWeightKgStr = await readSetting<string>("defaultWeightKg");
  const countryZoneMap = await readSetting<Record<string, string>>("countryZoneMap");

  const defaultDuty = parseFloat(defaultDutyStr ?? "0") || 0;
  const defaultShipping = parseFloat(defaultShippingStr ?? "0") || 0;
  const defaultWeightKg = parseFloat(defaultWeightKgStr ?? "0.1") || 0.1;

  let totalShippingUsd = params.shippingOverride ?? defaultShipping;

  if (dhlPricelist && dhlPricelist.length > 0) {
    const weight = params.weightKg ?? defaultWeightKg;
    const zone = params.zone ?? resolveZone(params.supplierCountry, countryZoneMap, defaultZone);
    const dhlRate = lookupDhlRate(dhlPricelist, weight, zone);
    if (dhlRate !== null) {
      totalShippingUsd = dhlRate;
    }
  }

  return calculateLandedCost({
    unitPriceUsd: params.unitPriceUsd,
    qty: params.qty,
    totalShippingUsd,
    dutyPercent: params.dutyPercentOverride ?? defaultDuty,
  });
}
