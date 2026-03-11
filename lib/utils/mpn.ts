/**
 * MPN normalization — ported from C:\Users\danny\Quotes\consolidate_quotes.py
 * Strips common packaging/reel suffixes to enable fuzzy matching across variants.
 */

const SUFFIX_PATTERNS: RegExp[] = [
  /[-_/]?T\d+$/i,
  /[-_/]?TR$/i,
  /[-_/]?TP$/i,
  /[-_/]?TAPE$/i,
  /[-_/]?REEL$/i,
  /[-_/]?G[E]?\d*$/i,
  /[-_/]?LF$/i,
  /[-_/]?ROHS$/i,
  /[-_/]?PBF$/i,
  /[-_/]?CT$/i,
  /[-_/]?H$/i,
  /[-_/]?R$/i,
  // IC package suffixes: D=DIP, N=PDIP, P=PDIP, F=ceramic, W=wide, S=SOP
  /(?<=\d)[DNPFWS]$/i,
];

export function normalizeMpn(mpn: string): string {
  if (!mpn || typeof mpn !== "string") return "";

  // Upper-case, remove whitespace and common separators
  let s = mpn.trim().toUpperCase().replace(/[\s\-_.\/]/g, "");

  // Iteratively strip known suffixes until stable
  let changed = true;
  while (changed) {
    changed = false;
    for (const re of SUFFIX_PATTERNS) {
      const stripped = s.replace(re, "");
      if (stripped !== s && stripped.length > 0) {
        s = stripped;
        changed = true;
      }
    }
  }
  return s;
}
