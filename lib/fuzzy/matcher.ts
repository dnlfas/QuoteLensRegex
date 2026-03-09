import Fuse from "fuse.js";
import { normalizeMpn } from "@/lib/utils/mpn";
import type { RequiredPart, FuseMatchResult } from "@/types";

// 0 = perfect match, 1 = no match. 0.4 means 60% similarity required.
const FUSE_THRESHOLD = 0.4;

export function buildFuseIndex(parts: RequiredPart[]): Fuse<RequiredPart> {
  // Pre-compute normalized MPNs for matching
  const normalizedParts = parts.map((p) => ({
    ...p,
    _normalizedMpn: normalizeMpn(p.mpn),
  }));

  return new Fuse(normalizedParts, {
    keys: ["_normalizedMpn"],
    threshold: FUSE_THRESHOLD,
    includeScore: true,
    ignoreLocation: true,
    distance: 100,
  });
}

/**
 * Match a supplier MPN to the RequiredParts list.
 * Returns null if no match within threshold.
 * If isExact=false, caller should store originalMpn in comments.
 */
export function matchMpn(
  supplierMpn: string,
  fuse: Fuse<RequiredPart & { _normalizedMpn: string }>
): FuseMatchResult | null {
  const normalized = normalizeMpn(supplierMpn);
  if (!normalized) return null;

  const results = fuse.search(normalized);
  if (!results.length) return null;

  const best = results[0];
  const score = best.score ?? 1;

  if (score >= FUSE_THRESHOLD) return null;

  const item = best.item as RequiredPart & { _normalizedMpn: string };
  const isExact = item._normalizedMpn === normalized;

  return {
    requiredPart: best.item,
    score,
    isExact,
  };
}
