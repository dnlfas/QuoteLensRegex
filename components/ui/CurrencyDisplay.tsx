"use client";

import { formatUsd } from "@/lib/utils/format";

interface CurrencyDisplayProps {
  value: number;
  className?: string;
  size?: "sm" | "md" | "lg";
}

const sizeClasses = {
  sm: "text-xs",
  md: "text-sm",
  lg: "text-base font-semibold",
};

export function CurrencyDisplay({
  value,
  className = "",
  size = "md",
}: CurrencyDisplayProps) {
  return (
    <span className={`font-mono tabular-nums ${sizeClasses[size]} ${className}`}>
      {formatUsd(value)}
    </span>
  );
}
