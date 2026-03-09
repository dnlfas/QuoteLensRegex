const SEARCH_URL = "https://api.mouser.com/api/v1/search/partnumber";

export interface MouserResult {
  mpn: string;
  manufacturer?: string;
  unitPrice?: number;
  bestPriceAtQty?: number;
  quantityAvailable?: number;
  productUrl?: string;
  datasheetUrl?: string;
  mouserPartNumber?: string;
  weightKg?: number;
}

type MouserPriceBreak = {
  Quantity?: number | null;
  Price?: string | null;  // e.g. "$1.2500"
  Currency?: string | null;
};

type MouserPart = {
  ManufacturerPartNumber?: string | null;
  Manufacturer?: string | null;
  MouserPartNumber?: string | null;
  AvailabilityInStock?: string | null;
  Quantity?: string | null;
  PriceBreaks?: MouserPriceBreak[] | null;
  ProductDetailUrl?: string | null;
  DataSheetUrl?: string | null;
  UnitWeightKg?: { UnitWeight?: number | null } | null;
};

function parseMouserPrice(price: string | null | undefined): number | undefined {
  if (!price) return undefined;
  const num = parseFloat(price.replace(/[^0-9.]/g, ""));
  return isNaN(num) || num <= 0 ? undefined : num;
}

function parseMouserStock(availability: string | null | undefined): number | undefined {
  if (!availability) return undefined;
  const match = availability.match(/[\d,]+/);
  if (!match) return undefined;
  const num = parseInt(match[0].replace(/,/g, ""), 10);
  return isNaN(num) ? undefined : num;
}

function bestPriceBreak(breaks: MouserPriceBreak[], qty: number): number | undefined {
  const applicable = breaks.filter(
    (b) => b.Quantity != null && b.Quantity <= qty && b.Price != null
  );
  if (applicable.length === 0) return undefined;
  applicable.sort((a, b) => (b.Quantity ?? 0) - (a.Quantity ?? 0));
  return parseMouserPrice(applicable[0].Price);
}


export async function fetchMouserPart(
  mpn: string,
  apiKey: string,
  qty = 1
): Promise<MouserResult | null> {
  const url = `${SEARCH_URL}?apiKey=${encodeURIComponent(apiKey)}`;

  const resp = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      SearchByPartRequest: {
        mouserPartNumber: mpn,
        partSearchOptions: "string",
      },
    }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Mouser search error: ${resp.status} ${body}`);
  }

  const json = await resp.json();

  if (json?.Errors?.length > 0) {
    throw new Error(`Mouser API error: ${json.Errors[0]?.Message ?? "Unknown"}`);
  }

  const parts: MouserPart[] = json?.SearchResults?.Parts ?? [];
  if (parts.length === 0) return null;

  // Prefer exact MPN match, fall back to first result
  const mpnUpper = mpn.toUpperCase();
  const part =
    parts.find(
      (p) => (p.ManufacturerPartNumber ?? "").toUpperCase() === mpnUpper
    ) ?? parts[0];

  const breaks = part.PriceBreaks ?? [];
  const unitPrice = parseMouserPrice(breaks.find((b) => b.Quantity === 1)?.Price);
  const stockStr = part.AvailabilityInStock ?? part.Quantity;
  const weightKg = part.UnitWeightKg?.UnitWeight ?? undefined;
  const productUrl = part.ProductDetailUrl || undefined;

  const datasheetUrl = part.DataSheetUrl || undefined;

  console.log(`[mouser] ${mpn}: mouserPN=${part.MouserPartNumber ?? "null"} unitPrice=${unitPrice ?? "null"} weightKg=${weightKg ?? "null"} datasheetUrl=${datasheetUrl ?? "null"}`);

  return {
    mpn: part.ManufacturerPartNumber ?? mpn,
    manufacturer: part.Manufacturer ?? undefined,
    unitPrice,
    bestPriceAtQty: bestPriceBreak(breaks, qty),
    quantityAvailable: parseMouserStock(stockStr),
    productUrl,
    datasheetUrl,
    mouserPartNumber: part.MouserPartNumber ?? undefined,
    weightKg: weightKg != null && weightKg > 0 ? weightKg : undefined,
  };
}
