"use client";

import { useState } from "react";
import { useNexar } from "@/hooks/useNexar";
import { useDigiKey } from "@/hooks/useDigiKey";
import { useMouser } from "@/hooks/useMouser";
import { useWebSearch } from "@/hooks/useWebSearch";
import { Spinner } from "@/components/ui/Spinner";
import { formatUsd, formatNumber } from "@/lib/utils/format";
import { useT } from "@/hooks/useT";

interface MarketIntelCellProps {
  mpn: string;
  qty: number;
  enabled: boolean;
  mfg?: string;
}

export function MarketIntelCell({ mpn, qty, enabled, mfg }: MarketIntelCellProps) {
  const t = useT();
  const [clicked, setClicked] = useState(false);
  const active = enabled || clicked;

  const { data: tpData, loading: tpLoading, error: tpError } = useNexar(active ? mpn : undefined, qty);
  const { data: dkData, loading: dkLoading, error: dkError } = useDigiKey(active ? mpn : undefined, qty, mfg);
  const { data: msData, loading: msLoading, error: msError } = useMouser(active ? mpn : undefined, qty);

  const { data: wsData, loading: wsLoading } = useWebSearch(active ? mpn : undefined, active, mfg);

  if (!active) {
    return (
      <div
        className="rounded-lg border border-dashed border-gray-200 p-3 text-center text-xs text-gray-400 cursor-pointer hover:border-gray-300 hover:text-gray-500 transition-colors"
        onClick={() => setClicked(true)}
      >
        {t.marketIntel.clickToLoad}
      </div>
    );
  }

  const loading = tpLoading || dkLoading || msLoading || wsLoading;
  if (loading && !tpData && !dkData && !msData && !wsData) {
    return (
      <div className="rounded-lg border border-gray-200 p-3 flex items-center justify-center">
        <Spinner size="sm" />
      </div>
    );
  }

  const hasNoData = !tpData && !dkData && !msData && !wsData && !wsLoading && !tpError && !dkError && !msError;
  if (hasNoData) {
    return (
      <div className="rounded-lg border border-gray-200 p-3 text-xs text-gray-400 text-center">
        {t.marketIntel.notFound}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-purple-200 bg-purple-50 p-3 flex flex-col gap-2">

      {/* ── TrustedParts section ── */}
      {tpError ? (
        <div className="text-xs text-red-500">{t.marketIntel.marketIntelError}</div>
      ) : tpData ? (
        <div className="flex flex-col gap-0.5">
          <div className="text-xs font-semibold text-purple-600 mb-0.5">{t.marketIntel.marketIntel}</div>

          {tpData.bestAuthPrice != null && tpData.bestAuthPrice > 0 ? (
            <>
              <div className="flex items-baseline gap-1">
                <span className="text-sm font-bold text-purple-900">
                  {formatUsd(tpData.bestAuthPrice)}
                </span>
                <span className="text-xs text-purple-500">@{qty.toLocaleString()}</span>
              </div>
              {tpData.bestAuthDistributor && (
                <div className="text-xs text-purple-700 font-medium truncate">
                  {tpData.bestAuthDistributor}
                </div>
              )}
              {tpData.bestAuthStock != null && tpData.bestAuthStock > 0 && (
                <div className="text-xs text-purple-600">
                  {t.marketIntel.stock}: <span className="font-medium">{formatNumber(tpData.bestAuthStock)}</span>
                </div>
              )}
            </>
          ) : tpData.medianPrice != null && tpData.medianPrice > 0 ? (
            <div className="flex items-baseline gap-1">
              <span className="text-sm font-bold text-purple-900">
                {formatUsd(tpData.medianPrice)}
              </span>
              <span className="text-xs text-purple-500">ref/1K</span>
            </div>
          ) : null}

          {tpData.totalStock != null && tpData.totalStock > 0 && (
            <div className="text-xs text-gray-400">
              {t.marketIntel.globalStock}:{" "}
              <span className="font-medium">{formatNumber(tpData.totalStock)}</span>
            </div>
          )}

          {tpData.manufacturer && (
            <div className="text-xs text-gray-500 truncate">{tpData.manufacturer}</div>
          )}

          {tpData.datasheetUrl && (
            <a
              href={tpData.datasheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-xs text-blue-600 hover:underline mt-0.5"
            >
              {t.marketIntel.datasheet}
            </a>
          )}
        </div>
      ) : null}

      {/* ── Digi-Key section ── */}
      {dkError ? (
        <div className="text-xs text-red-500">{t.marketIntel.digikeyError}</div>
      ) : dkData ? (
        <div className={`flex flex-col gap-0.5 ${tpData ? "border-t border-purple-200 pt-2" : ""}`}>
          <div className="text-xs font-semibold text-blue-600 mb-0.5">{t.marketIntel.digikey}</div>

          {(dkData.bestPriceAtQty ?? dkData.unitPrice) != null ? (
            <div className="flex items-baseline gap-1">
              <span className="text-sm font-bold text-blue-900">
                {formatUsd((dkData.bestPriceAtQty ?? dkData.unitPrice)!)}
              </span>
              <span className="text-xs text-blue-500">@{qty.toLocaleString()}</span>
            </div>
          ) : null}

          {dkData.quantityAvailable != null && dkData.quantityAvailable > 0 && (
            <div className="text-xs text-blue-700">
              {t.marketIntel.stock}: <span className="font-medium">{formatNumber(dkData.quantityAvailable)}</span>
            </div>
          )}

          <div className="flex gap-2 flex-wrap mt-0.5">
            {dkData.productUrl && (
              <a
                href={dkData.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-blue-600 hover:underline"
              >
                {t.marketIntel.buyOnDigikey}
              </a>
            )}
            {dkData.datasheetUrl && !tpData?.datasheetUrl && (
              <a
                href={dkData.datasheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-blue-600 hover:underline"
              >
                {t.marketIntel.datasheet}
              </a>
            )}
          </div>
        </div>
      ) : dkLoading ? (
        <div className={`flex items-center gap-1.5 text-xs text-gray-400 ${tpData ? "border-t border-purple-200 pt-2" : ""}`}>
          <Spinner size="sm" />
          {t.marketIntel.digikeyLoading}
        </div>
      ) : null}

      {/* ── Mouser section ── */}
      {msError ? (
        <div className={`text-xs text-red-500 ${tpData || dkData ? "border-t border-purple-200 pt-2" : ""}`}>
          {t.marketIntel.mouserError}
        </div>
      ) : msData ? (
        <div className={`flex flex-col gap-0.5 ${tpData || dkData ? "border-t border-purple-200 pt-2" : ""}`}>
          <div className="text-xs font-semibold text-green-700 mb-0.5">{t.marketIntel.mouser}</div>

          {(msData.bestPriceAtQty ?? msData.unitPrice) != null ? (
            <div className="flex items-baseline gap-1">
              <span className="text-sm font-bold text-green-900">
                {formatUsd((msData.bestPriceAtQty ?? msData.unitPrice)!)}
              </span>
              <span className="text-xs text-green-500">@{qty.toLocaleString()}</span>
            </div>
          ) : null}

          {msData.quantityAvailable != null && msData.quantityAvailable > 0 && (
            <div className="text-xs text-green-700">
              {t.marketIntel.stock} <span className="font-medium">{formatNumber(msData.quantityAvailable)}</span>
            </div>
          )}

          <div className="flex gap-2 flex-wrap mt-0.5">
            {msData.productUrl && (
              <a
                href={msData.productUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-green-700 hover:underline"
              >
                {t.marketIntel.buyOnMouser}
              </a>
            )}
            {msData.datasheetUrl && !tpData?.datasheetUrl && !dkData?.datasheetUrl && (
              <a
                href={msData.datasheetUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-green-700 hover:underline"
              >
                {t.marketIntel.datasheet}
              </a>
            )}
          </div>
        </div>
      ) : msLoading ? (
        <div className={`flex items-center gap-1.5 text-xs text-gray-400 ${tpData || dkData ? "border-t border-purple-200 pt-2" : ""}`}>
          <Spinner size="sm" />
          {t.marketIntel.mouserLoading}
        </div>
      ) : null}

      {/* ── LCSC section ── */}
      {wsLoading ? (
        <div className={`flex items-center gap-1.5 text-xs text-gray-400 ${tpData || dkData || msData ? "border-t border-purple-200 pt-2" : ""}`}>
          <Spinner size="sm" />
          {t.marketIntel.webSearchLoading}
        </div>
      ) : wsData ? (
        <div className={`flex flex-col gap-0.5 ${tpData || dkData || msData ? "border-t border-purple-200 pt-2" : ""}`}>
          <div className="text-xs font-semibold text-orange-600 mb-0.5">{wsData.source ?? t.marketIntel.webSearch}</div>
          {wsData.price != null && (
            <div className="flex items-baseline gap-1">
              {wsData.searchUrl ? (
                <a
                  href={wsData.searchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-bold text-orange-900 hover:underline"
                >
                  {formatUsd(wsData.price)}
                </a>
              ) : (
                <span className="text-sm font-bold text-orange-900">{formatUsd(wsData.price)}</span>
              )}
              {wsData.count != null && wsData.count > 1 && (
                <span className="text-xs text-orange-500">avg/{wsData.count}</span>
              )}
            </div>
          )}

          {/* ── Per-source breakdown from DuckDuckGo snippets ── */}
          {wsData.sources && wsData.sources.length > 0 && (
            <div className="flex flex-col gap-0.5 mt-0.5">
              {wsData.sources.map((s) => (
                <div key={s.url} className="flex items-center gap-1.5 text-xs flex-wrap">
                  <a
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-orange-700 hover:underline truncate max-w-[110px]"
                  >
                    {s.domain}
                  </a>
                  {s.price != null ? (
                    <span className="font-medium text-orange-900">{formatUsd(s.price)}</span>
                  ) : null}
                  {s.inStock === true && (
                    <span className="text-green-600">
                      {s.stockQty != null ? `${formatNumber(s.stockQty)} pcs` : "in stock"}
                    </span>
                  )}
                  {s.inStock === false && (
                    <span className="text-red-400">out of stock</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}
