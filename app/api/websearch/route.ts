import { NextRequest, NextResponse } from "next/server";
import { lookupPlcCity } from "@/lib/plcCityStock";

// Fixed FX rates for non-USD currencies → USD
const FX: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27 };

// USD:  US$410.99  $410.99  USD 410  410.99 USD
// EUR:  €410.99  EUR 410  410.99 EUR
// GBP:  £410.99  GBP 410  410.99 GBP
const PRICE_RE =
  /(?:US\$|\$|USD\s*|EUR\s*|€|GBP\s*|£)(\d{1,7}(?:[.,]\d{1,2})?)|((\d{1,7}(?:[.,]\d{1,2})?)\s*(USD|EUR|GBP)\b)/gi;

// Installment/recurring suffixes to reject (checked after the match)
const INSTALLMENT_RE = /^\s*\/\s*mo|per\s*mo|\/\s*month|per\s*month|\/\s*week|\/\s*yr|\/\s*year/i;
// Prefixes to reject (installments, discounts — checked before the match)
const INSTALLMENT_BEFORE_RE = /payments?\s+of\s*$|installments?\s+of\s*$|interest.free.*of\s*$|save\s*$|save\s+up\s+to\s*$|discount\s+of\s*$/i;

function currencyFromPrefix(match: string): string {
  if (match.startsWith("EUR") || match.startsWith("€")) return "EUR";
  if (match.startsWith("GBP") || match.startsWith("£")) return "GBP";
  return "USD";
}

function extractPrices(text: string): number[] {
  const prices: number[] = [];
  let m: RegExpExecArray | null;
  PRICE_RE.lastIndex = 0;
  while ((m = PRICE_RE.exec(text)) !== null) {
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 15);
    if (INSTALLMENT_RE.test(after)) continue;
    const before = text.slice(Math.max(0, m.index - 40), m.index);
    if (INSTALLMENT_BEFORE_RE.test(before)) continue;
    // Group 1: prefix-style  (US$/EUR/€/GBP/£ NUMBER)
    // Group 3+4: suffix-style (NUMBER USD/EUR/GBP)
    const numStr = m[1] ?? m[3];
    const currency = m[1] != null ? currencyFromPrefix(m[0]) : (m[4]?.toUpperCase() ?? "USD");
    if (!numStr || /^\d{5,}$/.test(numStr)) continue;
    const local = parseFloat(numStr.replace(",", "."));
    if (isNaN(local) || local < 0.01 || local > 9_999) continue;
    const usd = local * (FX[currency] ?? 1);
    prices.push(Math.round(usd * 100) / 100);
  }
  return prices;
}

function medianPrice(prices: number[]): number | undefined {
  if (!prices.length) return undefined;
  const s = [...prices].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

const IN_STOCK_RE  = /\bin[\s-]?stock\b/i;
const OUT_STOCK_RE = /out[\s-]of[\s-]stock/i;
const STOCK_QTY_RE = /(\d[\d,]+)\s*(?:in[\s-]?stock|pcs?\.?\s*(?:in[\s-]?)?stock|available\s*to\s*ship)/i;

function extractStockInfo(text: string): { inStock?: boolean; stockQty?: number } {
  if (OUT_STOCK_RE.test(text)) return { inStock: false };
  if (!IN_STOCK_RE.test(text)) return {};
  const m = STOCK_QTY_RE.exec(text);
  const qty = m ? parseInt(m[1].replace(/,/g, ""), 10) : undefined;
  return { inStock: true, stockQty: qty && qty > 0 ? qty : undefined };
}

// Domains to crawl when they appear in DDG results (even without snippet price)
const PRIORITY_CRAWL_DOMAINS = new Set([
  "radwell.com", "radwell.co.uk",
  "plc-city.com",
  "digipart.com",
  "automation24.com",
]);

// JS-rendered domains: can't scrape price, but show the DDG URL as a link if found
const LINK_ONLY_DOMAINS = new Set([
  "radwell.com", "radwell.co.uk",
]);

// Domains with unreliable prices (auctions, classifieds, aggregators)
const BLOCKED_DOMAINS = new Set([
  "ebay.com", "ebay.co.uk", "ebay.de", "ebay.fr", "ebay.com.au",
  "ebay.ca", "ebay.es", "ebay.it",
  "amazon.com", "amazon.co.uk", "amazon.de", "amazon.fr", "amazon.ca",
  "octopart.com",
  "rs-online.com", "uk.rs-online.com", "my.rs-online.com", "de.rs-online.com",
]);

const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124 Safari/537.36",
  Accept: "text/html,application/xhtml+xml",
  "Accept-Language": "en-US,en;q=0.9",
};

// Server-side in-memory cache — prevents hammering DuckDuckGo during dev
const DDG_CACHE = new Map<string, { html: string; ts: number }>();
const DDG_CACHE_TTL = 30 * 60 * 1000; // 30 minutes

async function fetchDDG(query: string): Promise<string | null> {
  const cached = DDG_CACHE.get(query);
  if (cached && Date.now() - cached.ts < DDG_CACHE_TTL) return cached.html;
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`,
      { headers: FETCH_HEADERS, cache: "no-store", signal: AbortSignal.timeout(8000) }
    );
    if (!res.ok) return null;
    const html = await res.text();
    DDG_CACHE.set(query, { html, ts: Date.now() });
    return html;
  } catch {
    return null;
  }
}

function decodeEntities(html: string): string {
  return html
    .replace(/&euro;/gi, "€")
    .replace(/&pound;/gi, "£")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

// Crawl a single URL and return price + stock info extracted from the page
async function crawlUrl(
  url: string,
  mpn?: string
): Promise<{ price?: number; inStock?: boolean; stockQty?: number } | null> {
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const html = await res.text();
    const text = decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
    // Reject page if the exact MPN doesn't appear in the text
    if (mpn && !text.toUpperCase().includes(mpn.toUpperCase())) return null;
    const prices = extractPrices(text);
    if (!prices.length) return null;
    prices.sort((a, b) => a - b);
    const price = prices[Math.floor(prices.length / 2)];
    const outOfStock = OUT_STOCK_RE.test(text);
    const inStock = outOfStock ? false : IN_STOCK_RE.test(text) ? true : undefined;
    const sqm = STOCK_QTY_RE.exec(text);
    const sqv = sqm ? parseInt(sqm[1].replace(/,/g, ""), 10) : undefined;
    const stockQty = sqv && sqv > 0 ? sqv : undefined;
    return { price, inStock, stockQty };
  } catch {
    return null;
  }
}

// Guaranteed crawl targets — always attempted regardless of DDG results
// These are server-rendered distributor search/product pages known to contain prices in HTML
const FIXED_CRAWL_TARGETS: Array<{ domain: string; url: (mpn: string) => string }> = [
  {
    domain: "digipart.com",
    url: (mpn) => `https://www.digipart.com/part/${encodeURIComponent(mpn)}`,
  },
  {
    domain: "plc-city.com",
    url: (mpn) => `https://www.plc-city.com/shop/en/${mpn.toLowerCase()}.html`,
  },
  {
    domain: "automation24.com",
    url: (mpn) => `https://www.automation24.com/search?q=${encodeURIComponent(mpn)}`,
  },
  {
    domain: "i-automation.co.uk",
    url: (mpn) => `https://www.i-automation.co.uk/search?q=${encodeURIComponent(mpn)}`,
  },
  {
    domain: "onlinecomponents.com",
    url: (mpn) => `https://www.onlinecomponents.com/search/?q=${encodeURIComponent(mpn)}`,
  },
];

export async function POST(req: NextRequest) {
  const { mpn, mfg } = await req.json();
  if (!mpn) return NextResponse.json({ notFound: true });

  try {
    // Run DDG search + fixed crawl targets + PLC-City stock file all in parallel
    const fixedUrls = FIXED_CRAWL_TARGETS.map((t) => t.url(mpn));
    const ddgQuery = mfg ? `"${mpn}" ${mfg} price` : `"${mpn}" price`;
    const [html, plcCityStock, ...fixedResults] = await Promise.all([
      fetchDDG(ddgQuery),
      lookupPlcCity(mpn),
      ...fixedUrls.map((u) => crawlUrl(u, mpn)),
    ]);

    const seenDomains = new Set<string>();
    const sources: Array<{ url: string; domain: string; price?: number; inStock?: boolean; stockQty?: number }> = [];

    // ── Inject PLC-City stock file result (exact product URL from local Excel) ──
    if (plcCityStock != null) {
      seenDomains.add("plc-city.com"); // always block fixed crawl target for this domain
      let plcPrice = plcCityStock.price;
      if (plcPrice == null) {
        const crawled = await crawlUrl(plcCityStock.url, mpn);
        plcPrice = crawled?.price ?? null;
      }
      sources.push({
        url: plcCityStock.url,
        domain: "plc-city.com",
        price: plcPrice ?? undefined,
        inStock: plcCityStock.inStock,
        stockQty: plcCityStock.stockQty,
      });
    }

    // ── Inject fixed crawl results ──
    FIXED_CRAWL_TARGETS.forEach(({ domain }, i) => {
      const r = fixedResults[i];
      if (r?.price != null && !seenDomains.has(domain)) {
        seenDomains.add(domain);
        if (sources.length < 10)
          sources.push({ url: fixedUrls[i], domain, price: r.price, inStock: r.inStock, stockQty: r.stockQty });
      }
    });

    // ── Parse DDG results if available ──
    const priorityToCrawl: Array<{ url: string; domain: string }> = [];
    const urlsToMaybeCrawl: Array<{ url: string; domain: string }> = [];

    if (html) {
      const urlPositions: Array<{ url: string; pos: number }> = [];
      const urlRE = /href="\/\/duckduckgo\.com\/l\/\?uddg=([^"&]+)/gi;
      let um: RegExpExecArray | null;
      while ((um = urlRE.exec(html)) !== null) {
        try {
          const decoded = decodeURIComponent(um[1]);
          if (decoded.startsWith("http") && !decoded.includes("duckduckgo.com"))
            urlPositions.push({ url: decoded, pos: um.index });
        } catch { /* skip */ }
      }

      const snippetPositions: Array<{ text: string; pos: number }> = [];
      const snippetRE = /class="result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|span)>/gi;
      let sn: RegExpExecArray | null;
      while ((sn = snippetRE.exec(html)) !== null) {
        snippetPositions.push({ text: decodeEntities(sn[1].replace(/<[^>]+>/g, " ")), pos: sn.index });
      }

      for (const { url, pos } of urlPositions) {
        try {
          const domain = new URL(url).hostname.replace(/^www\./, "");
          if (seenDomains.has(domain) || BLOCKED_DOMAINS.has(domain)) continue;
          seenDomains.add(domain);
          const snippet = snippetPositions.find((s) => s.pos > pos);
          const price = medianPrice(snippet ? extractPrices(snippet.text) : []);
          if (price == null) {
            if (PRIORITY_CRAWL_DOMAINS.has(domain)) priorityToCrawl.push({ url, domain });
            else if (urlsToMaybeCrawl.length < 6) urlsToMaybeCrawl.push({ url, domain });
            continue;
          }
          // Snippet has a price — queue for crawl to confirm it's the right product page
          if (urlsToMaybeCrawl.length < 6) urlsToMaybeCrawl.push({ url, domain });
        } catch { /* skip */ }
      }
    }

    // ── Crawl priority domains from DDG results ──
    if (priorityToCrawl.length > 0) {
      const crawlResults = await Promise.allSettled(
        priorityToCrawl.map(async ({ url, domain }) => {
          const r = await crawlUrl(url, mpn);
          return { url, domain, crawl: r };
        })
      );
      for (const r of crawlResults) {
        if (r.status !== "fulfilled") continue;
        const { url, domain, crawl } = r.value;
        if (crawl?.price != null) {
          if (sources.length < 10) sources.push({ url, domain, price: crawl.price, inStock: crawl.inStock, stockQty: crawl.stockQty });
        } else if (LINK_ONLY_DOMAINS.has(domain)) {
          // JS-rendered: show link without price — presence in DDG confirms availability
          if (sources.length < 10) sources.push({ url, domain });
        }
      }
    }

    // ── Global price pool: DDG snippets + crawled sources ──
    const allPrices: number[] = [];
    if (html) {
      const blockRE = /class="result(?:__snippet|__title)[^"]*"[^>]*>([\s\S]*?)<\/(?:a|span)>/gi;
      let bm: RegExpExecArray | null;
      while ((bm = blockRE.exec(html)) !== null) {
        allPrices.push(...extractPrices(decodeEntities(bm[1].replace(/<[^>]+>/g, " "))));
      }
      allPrices.push(...extractPrices(decodeEntities(html.replace(/<[^>]+>/g, " "))));
    }
    for (const s of sources) if (s.price != null) allPrices.push(s.price);

    // ── Crawl remaining URLs to confirm exact product pages ──
    if (urlsToMaybeCrawl.length > 0) {
      const crawlResults = await Promise.allSettled(
        urlsToMaybeCrawl.slice(0, 5).map(async ({ url, domain }) => {
          const r = await crawlUrl(url, mpn);
          return r ? { url, domain, ...r } : null;
        })
      );
      for (const r of crawlResults) {
        if (r.status === "fulfilled" && r.value?.price != null) {
          const { url, domain, price, inStock, stockQty } = r.value;
          allPrices.push(price);
          if (sources.length < 10) sources.push({ url, domain, price, inStock, stockQty });
        }
      }
    }

    if (!allPrices.length && !sources.length) return NextResponse.json({ notFound: true });

    const searchUrl = `https://duckduckgo.com/?q=${encodeURIComponent(ddgQuery)}&ia=shopping`;

    if (!allPrices.length) {
      // Have sources (e.g. PLC-City stock) but no price data — return sources without avg
      return NextResponse.json({ price: null, count: 0, source: "Web", searchUrl, sources });
    }

    allPrices.sort((a, b) => a - b);
    const slice = allPrices.length >= 4
      ? allPrices.slice(1, 4)
      : allPrices.length >= 2
        ? allPrices.slice(1)
        : allPrices;
    const price = slice.reduce((s, v) => s + v, 0) / slice.length;

    return NextResponse.json({ price, count: allPrices.length, source: "Web", searchUrl, sources });
  } catch {
    return NextResponse.json({ notFound: true });
  }
}
