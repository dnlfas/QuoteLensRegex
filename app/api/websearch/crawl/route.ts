import { NextRequest, NextResponse } from "next/server";

// Shared price extraction logic (mirrors /api/websearch)
const PRICE_RE =
  /(?:US\$|\$|USD\s*|EUR\s*|€|GBP\s*|£)(\d{1,7}(?:[.,]\d{1,2})?)|((\d{1,7}(?:[.,]\d{1,2})?)\s*(USD|EUR|GBP)\b)/gi;
const INSTALLMENT_RE = /^\s*\/\s*mo|per\s*mo|\/\s*month|per\s*month|\/\s*week|\/\s*yr|\/\s*year/i;
const INSTALLMENT_BEFORE_RE =
  /payments?\s+of\s*$|installments?\s+of\s*$|interest.free.*of\s*$|save\s*$|save\s+up\s+to\s*$|discount\s+of\s*$/i;

// Stock detection
const IN_STOCK_RE  = /\bin[\s-]?stock\b/i;
const OUT_STOCK_RE = /out[\s-]of[\s-]stock|out\s*of\s*stock/i;
const STOCK_QTY_RE = /(\d[\d,]+)\s*(?:in[\s-]?stock|pcs?\.?\s*(?:in[\s-]?)?stock|available\s*to\s*ship)/i;

function extractBestPrice(text: string): number | null {
  const re = new RegExp(PRICE_RE.source, "gi");
  const prices: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 15);
    if (INSTALLMENT_RE.test(after)) continue;
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (INSTALLMENT_BEFORE_RE.test(before)) continue;
    const numStr = m[1] ?? m[2];
    if (/^\d{5,}$/.test(numStr)) continue;
    const val = parseFloat(numStr.replace(",", "."));
    if (!isNaN(val) && val >= 0.01 && val <= 9_999) prices.push(val);
  }
  if (!prices.length) return null;
  prices.sort((a, b) => a - b);
  // Return median to avoid outliers
  return prices[Math.floor(prices.length / 2)];
}

export interface CrawlSource {
  url: string;
  domain: string;
  price?: number;
  inStock?: boolean;
  stockQty?: number;
}

async function crawlOne(url: string): Promise<CrawlSource | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    const domain = new URL(url).hostname.replace(/^www\./, "");
    const price = extractBestPrice(text) ?? undefined;
    const outOfStock = OUT_STOCK_RE.test(text);
    const inStock = outOfStock ? false : IN_STOCK_RE.test(text) ? true : undefined;
    const sqm = STOCK_QTY_RE.exec(text);
    const sqv = sqm ? parseInt(sqm[1].replace(/,/g, ""), 10) : undefined;
    const stockQty = sqv && sqv > 0 ? sqv : undefined;
    return { url, domain, price, inStock, stockQty };
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const { urls } = await req.json() as { urls?: string[] };
  if (!Array.isArray(urls) || !urls.length) return NextResponse.json({ sources: [] });

  const settled = await Promise.allSettled(urls.slice(0, 6).map(crawlOne));
  const sources: CrawlSource[] = settled
    .filter((r): r is PromiseFulfilledResult<CrawlSource> =>
      r.status === "fulfilled" && r.value != null
    )
    .map((r) => r.value);

  return NextResponse.json({ sources });
}
