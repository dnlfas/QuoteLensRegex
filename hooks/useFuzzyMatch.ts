"use client";

import { useMemo } from "react";
import { buildFuseIndex, matchMpn } from "@/lib/fuzzy/matcher";
import { useRequiredParts } from "@/hooks/useRequiredParts";
import type { FuseMatchResult } from "@/types";

export function useFuzzyMatcher(): (supplierMpn: string) => FuseMatchResult | null {
  const parts = useRequiredParts() ?? [];
  // Rebuild index only when parts count changes (stable reference optimization)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fuseIndex = useMemo(() => buildFuseIndex(parts), [parts.length]);

  return (supplierMpn: string): FuseMatchResult | null => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return matchMpn(supplierMpn, fuseIndex as any);
  };
}
