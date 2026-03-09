/** Format a USD value — 4 decimals for sub-$1 values, 2 for everything else */
export function formatUsd(value: number): string {
  const decimals = value < 1 ? 4 : 2;
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

/** Format a large number with commas */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-US").format(value);
}

/** Parse lead time string into approximate days (for filtering) */
export function parseLeadTimeDays(leadTime: string | undefined): number | null {
  if (!leadTime) return null;
  const lower = leadTime.toLowerCase();

  if (lower.includes("stock") || lower.includes("immediate") || lower.includes("ready")) {
    return 0;
  }

  // "8 weeks" → 56
  const weekMatch = lower.match(/(\d+)\s*week/);
  if (weekMatch) return parseInt(weekMatch[1]) * 7;

  // "14-21 days" → take the max
  const dayRangeMatch = lower.match(/(\d+)\s*[-–]\s*(\d+)\s*day/);
  if (dayRangeMatch) return parseInt(dayRangeMatch[2]);

  // "14 days"
  const dayMatch = lower.match(/(\d+)\s*day/);
  if (dayMatch) return parseInt(dayMatch[1]);

  // Single number = assume days
  const singleNum = lower.match(/^(\d+)$/);
  if (singleNum) return parseInt(singleNum[1]);

  return null;
}
