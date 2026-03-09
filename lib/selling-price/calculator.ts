/** Internal constants for the 2026 suggested selling price algorithm */
const BUFFER_RATE = 3.15;       // ILS per USD (fixed internal rate)
const SHIPPING_PER_KG = 11.20;  // USD per kg chargeable weight
const FIXED_HANDLING = 50.00;   // USD fixed per-order handling fee
const MARGIN = 1.80;            // 80% gain

function roundToHalf(n: number): number {
  return Math.round(n * 2) / 2;
}

export interface SuggestedPriceResult {
  // inputs echoed back for display
  allPricesUsd: number[];      // sorted price pool
  selectedPriceUsd: number;    // 2nd lowest price (or lowest if only 1)
  weightKg: number;
  qty: number;
  // step-by-step sums
  filteredBaseUsd: number;     // = selectedPriceUsd (alias kept for compat)
  totalShippingUsd: number;    // weightKg × qty × 11.20 + 50
  logisticsUsd: number;        // totalShippingUsd / qty  (per-unit)
  landedUsd: number;           // filteredBaseUsd + logisticsUsd
  landedIls: number;           // landedUsd × 3.15
  suggestedNis: number;        // landedIls × 1.80, rounded to 0.50
  newCustomerNis: number;      // suggestedNis × 0.90, rounded to 0.50
}

/**
 * Calculate suggested net selling price per unit (ILS excl. VAT) for an MPN.
 *
 * Digi-Key is treated as another supplier — if dkUnitPriceUsd is provided
 * it is included in the price pool before outlier filtering, not used as a cap.
 *
 * @param unitPricesUsd   Unit prices from supplier quotes in USD
 * @param weightKg        Unit weight for logistics calculation
 * @param qty             Order quantity — spreads fixed handling across all units
 * @param dkUnitPriceUsd  Digi-Key price to include in the pool (optional)
 */
export function calculateSuggestedPrice(
  unitPricesUsd: number[],
  weightKg: number,
  qty: number,
  dkUnitPriceUsd?: number
): SuggestedPriceResult | null {
  // Merge DK into the pool as a regular supplier
  const all = [...unitPricesUsd, ...(dkUnitPriceUsd != null ? [dkUnitPriceUsd] : [])];
  const prices = all.filter((p) => p > 0);
  if (prices.length === 0) return null;

  // Step 1: pick 2nd lowest price as base (1st lowest if only one quote)
  const sorted = [...prices].sort((a, b) => a - b);
  const selectedPriceUsd = sorted.length >= 2 ? sorted[1] : sorted[0];
  const filteredBaseUsd = selectedPriceUsd;

  // Step 2: logistics — chargeable weight is for the full order, then per-unit
  const totalShippingUsd = (weightKg * qty * SHIPPING_PER_KG) + FIXED_HANDLING;
  const logisticsUsd = totalShippingUsd / qty;

  // Step 3: USD → ILS
  const landedUsd = filteredBaseUsd + logisticsUsd;
  const landedIls = landedUsd * BUFFER_RATE;

  // Step 4: apply margin
  const suggestedNis = roundToHalf(landedIls * MARGIN);
  const newCustomerNis = roundToHalf(suggestedNis * 0.90);

  return {
    allPricesUsd: sorted,
    selectedPriceUsd,
    weightKg,
    qty,
    filteredBaseUsd,
    totalShippingUsd,
    logisticsUsd,
    landedUsd,
    landedIls,
    suggestedNis,
    newCustomerNis,
  };
}
