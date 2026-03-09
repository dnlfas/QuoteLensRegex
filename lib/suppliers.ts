/** Recognized supplier short names — order matters (more specific first) */
const KNOWN_SUPPLIERS = [
  'PARTSONE',
  'GIMICHIPS',
  'XINSHOP',
  'HANTECH',
  'HUESPORT',
  'COPCHIP',
  'ANGRAND',
  'RADWELL',
  'INT-TECHNICS',
  'E-ELECTROSHOPS',
  'SDES',
  'ANDE',
  'ACT',
  'HC',
];

/**
 * Normalise a raw supplier name to a recognised short name when possible.
 * Matching is case-insensitive substring / token search.
 * If no match, returns the original name unchanged.
 */
export function normalizeSupplierName(raw: string | undefined): string | undefined {
  if (!raw) return raw;
  const needle = raw.toUpperCase().replace(/[-\s]+/g, '');
  for (const known of KNOWN_SUPPLIERS) {
    const key = known.toUpperCase().replace(/[-\s]+/g, '');
    if (needle.includes(key)) return known;
  }
  return raw;
}
