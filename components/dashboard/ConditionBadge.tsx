"use client";

import { Badge } from "@/components/ui/Badge";
import { useT } from "@/hooks/useT";
import type { PartCondition } from "@/types";

export function ConditionBadge({ condition }: { condition: PartCondition }) {
  const t = useT();
  switch (condition) {
    case "New":
      return <Badge variant="green">{t.condition.New}</Badge>;
    case "Refurbished":
      return <Badge variant="amber">{t.condition.Refurbished}</Badge>;
    default:
      return <Badge variant="gray">{t.condition.Unknown}</Badge>;
  }
}
