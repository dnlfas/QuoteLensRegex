const TOKEN_URL = "https://api.digikey.com/v1/oauth2/token";
const SEARCH_URL = "https://api.digikey.com/products/v4/search/keyword";
const MPN_SEARCH_URL = "https://api.digikey.com/products/v4/search/manufacturerproductnumber";
const DETAILS_BASE = "https://api.digikey.com/products/v4/search";

export interface DigiKeyResult {
  mpn: string;
  manufacturer?: string;
  unitPrice?: number;
  bestPriceAtQty?: number;
  quantityAvailable?: number;
  productUrl?: string;
  datasheetUrl?: string;
  digiKeyPartNumber?: string;
  weightKg?: number;
}

type DKPricingBreak = {
  BreakQuantity?: number | null;
  UnitPrice?: number | null;
};

type DKParameter = {
  ParameterText?: string | null;
  ValueText?: string | null;
};

type DKProductVariation = {
  DigiKeyProductNumber?: string | null;
  StandardPricing?: DKPricingBreak[] | null;
};

// DK v4 keyword search response uses these field names
type DKProduct = {
  ManufacturerProductNumber?: string | null;
  /** Legacy alias — present in some endpoints */
  ManufacturerPartNumber?: string | null;
  Manufacturer?: { Name?: string | null } | null;
  UnitPrice?: number | null;
  QuantityAvailable?: number | null;
  ProductUrl?: string | null;
  DatasheetUrl?: string | null;
  /** Legacy alias — present in some endpoints */
  PrimaryDatasheet?: string | null;
  ProductVariations?: DKProductVariation[] | null;
  StandardPricing?: DKPricingBreak[] | null;
  Parameters?: DKParameter[] | null;
};

/** Parse weight from DK Parameters array. Returns kg, or undefined if not found. */
function parseDKWeightKg(params: DKParameter[]): number | undefined {
  const p = params.find((p) =>
    p.ParameterText?.toLowerCase().includes("weight")
  );
  if (!p?.ValueText) return undefined;
  const raw = p.ValueText.trim().toLowerCase();
  const num = parseFloat(raw);
  if (isNaN(num) || num <= 0) return undefined;
  if (raw.includes("kg")) return num;
  if (raw.includes("oz")) return num * 0.0283495;
  if (raw.includes("lb")) return num * 0.453592;
  if (raw.includes("mg")) return num / 1_000_000;
  // assume grams
  return num / 1000;
}

// Token cache (lives for the process lifetime — fine for serverless cold starts)
let cachedToken: { token: string; expiresAt: number } | null = null;

/** Retry a fetch up to `maxAttempts` times on 5xx / network errors with exponential backoff */
async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      await new Promise((r) => setTimeout(r, 500 * 2 ** (attempt - 1))); // 500 ms, 1 s
    }
    try {
      const resp = await fetch(url, init);
      if (resp.status < 500) return resp; // success or 4xx — don't retry
      lastErr = new Error(`HTTP ${resp.status}`);
    } catch (err) {
      lastErr = err; // network error — retry
    }
  }
  throw lastErr;
}

async function getToken(clientId: string, clientSecret: string): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.expiresAt - 60_000) {
    return cachedToken.token;
  }

  const resp = await fetchWithRetry(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: clientId,
      client_secret: clientSecret,
    }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Digi-Key OAuth error: ${resp.status} ${body}`);
  }

  const json = await resp.json();
  cachedToken = {
    token: json.access_token,
    expiresAt: Date.now() + (json.expires_in ?? 3600) * 1000,
  };
  return cachedToken.token;
}

function bestPriceBreak(pricing: DKPricingBreak[], qty: number): number | undefined {
  const applicable = pricing.filter(
    (p) => p.BreakQuantity != null && p.UnitPrice != null && p.BreakQuantity <= qty
  );
  if (applicable.length === 0) return undefined;
  applicable.sort((a, b) => (b.BreakQuantity ?? 0) - (a.BreakQuantity ?? 0));
  const price = applicable[0].UnitPrice;
  return price != null && price > 0 ? price : undefined;
}

/**
 * Fetch full product details for a known DigiKey part number.
 * Returns the datasheet URL (PrimaryDatasheet or first media PDF), or undefined.
 */
export async function fetchDigiKeyDatasheetUrl(
  digiKeyPartNumber: string,
  clientId: string,
  clientSecret: string
): Promise<string | undefined> {
  const token = await getToken(clientId, clientSecret);
  const url = `${DETAILS_BASE}/${encodeURIComponent(digiKeyPartNumber)}/productdetails`;

  const resp = await fetchWithRetry(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "X-DIGIKEY-Client-Id": clientId,
      "X-DIGIKEY-Locale-Site": "US",
      "X-DIGIKEY-Locale-Language": "en",
      "X-DIGIKEY-Locale-Currency": "USD",
    },
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Digi-Key product details error: ${resp.status} ${body}`);
  }

  const json = await resp.json();
  const product = json?.Product ?? json;

  // Primary datasheet field
  if (product?.PrimaryDatasheet) return product.PrimaryDatasheet as string;

  // Media links — look for a PDF
  const media: Array<{ MediaType?: string; Url?: string }> = product?.MediaLinks ?? [];
  const pdf = media.find(
    (m) => m.MediaType?.toLowerCase().includes("datasheet") && m.Url
  );
  if (pdf?.Url) return pdf.Url;

  return undefined;
}

export async function fetchDigiKeyPart(
  mpn: string,
  clientId: string,
  clientSecret: string,
  qty = 1,
  mfg?: string
): Promise<DigiKeyResult | null> {
  const token = await getToken(clientId, clientSecret);
  const dkHeaders = {
    Authorization: `Bearer ${token}`,
    "X-DIGIKEY-Client-Id": clientId,
    "X-DIGIKEY-Locale-Site": "US",
    "X-DIGIKEY-Locale-Language": "en",
    "X-DIGIKEY-Locale-Currency": "USD",
    "Content-Type": "application/json",
  };

  const mpnUpper = mpn.toUpperCase();
  const mfgUpper = mfg?.trim().toUpperCase();
  const mfgMatches = (p: DKProduct) =>
    !mfgUpper ||
    (p.Manufacturer?.Name ?? "").toUpperCase().includes(mfgUpper) ||
    mfgUpper.includes((p.Manufacturer?.Name ?? "").toUpperCase().replace(/\s+/g, ""));
  const getMpn = (p: DKProduct) =>
    (p.ManufacturerProductNumber ?? p.ManufacturerPartNumber ?? "").toUpperCase();

  function selectBest(products: DKProduct[]): DKProduct | null {
    // Helper: DK part number from first variation (e.g. "P0024-ND")
    const getDkPn = (p: DKProduct) =>
      (p.ProductVariations?.[0]?.DigiKeyProductNumber ?? "").toUpperCase();

    const result =
      // 1. Exact MPN + matching manufacturer
      products.find((p) => getMpn(p) === mpnUpper && mfgMatches(p)) ??
      // 2. Exact MPN any manufacturer
      products.find((p) => getMpn(p) === mpnUpper) ??
      // 3. DK part number is exactly MPN or MPN + "-ND" suffix (e.g. P0024-ND for P0024)
      products.find((p) => {
        const dkpn = getDkPn(p);
        return dkpn === mpnUpper || dkpn === `${mpnUpper}-ND` || dkpn.startsWith(`${mpnUpper}-`);
      }) ??
      null;

    if (!result) {
      console.log(`[digikey] selectBest(${mpn}): no match. candidates=`, products.map(p => `${getMpn(p)}|${getDkPn(p)}`));
    }
    return result;
  }

  // Step 1: keyword search (broad, returns up to 25 results)
  const kwResp = await fetchWithRetry(SEARCH_URL, {
    method: "POST",
    headers: dkHeaders,
    body: JSON.stringify({
      Keywords: mpn,
      Limit: 25,
      Filters: { MarketplaceFilter: "ExcludeMarketplace" },
    }),
  });
  if (!kwResp.ok) {
    const body = await kwResp.text();
    throw new Error(`Digi-Key search error: ${kwResp.status} ${body}`);
  }
  const kwJson = await kwResp.json();
  const kwProducts: DKProduct[] = kwJson?.Products ?? [];

  let product = await selectBest(kwProducts);

  // Step 2: MPN-specific search endpoint
  if (!product) {
    try {
      const mpnResp = await fetchWithRetry(MPN_SEARCH_URL, {
        method: "POST",
        headers: dkHeaders,
        body: JSON.stringify({
          ManufacturerProductNumber: mpn,
          Limit: 10,
          Filters: { MarketplaceFilter: "ExcludeMarketplace" },
        }),
      });
      if (mpnResp.ok) {
        const mpnJson = await mpnResp.json();
        const mpnProducts: DKProduct[] = mpnJson?.Products ?? [];
        product = selectBest(mpnProducts);
      }
    } catch { /* continue to step 3 */ }
  }

  // Step 3: direct product details lookup using "${mpn}-ND" (common DK part number pattern)
  if (!product) {
    try {
      const detailsResp = await fetchWithRetry(
        `${DETAILS_BASE}/${encodeURIComponent(`${mpn}-ND`)}/productdetails`,
        { method: "GET", headers: dkHeaders }
      );
      if (detailsResp.ok) {
        const detailsJson = await detailsResp.json();
        const p: DKProduct | undefined = detailsJson?.Product ?? undefined;
        if (p) product = p;
      }
    } catch { /* not found via -ND pattern */ }
  }

  if (!product) return null;

  // DK v4 keyword search nests pricing + DK part number inside ProductVariations
  const variation = product.ProductVariations?.[0];
  const pricing: DKPricingBreak[] =
    variation?.StandardPricing ?? product.StandardPricing ?? [];
  const dkPartNumber =
    variation?.DigiKeyProductNumber ?? undefined;

  const weightKg = parseDKWeightKg(product.Parameters ?? []);
  const datasheetUrl =
    product.DatasheetUrl ?? product.PrimaryDatasheet ?? undefined;

  console.log(`[digikey] ${mpn}: dkPN=${dkPartNumber ?? "null"} datasheet=${datasheetUrl ?? "null"}`);

  return {
    mpn: product.ManufacturerProductNumber ?? product.ManufacturerPartNumber ?? mpn,
    manufacturer: product.Manufacturer?.Name ?? undefined,
    unitPrice: (() => {
      const p = pricing.find((p) => p.BreakQuantity === 1)?.UnitPrice ?? product.UnitPrice;
      return p != null && p > 0 ? p : undefined;
    })(),
    bestPriceAtQty: bestPriceBreak(pricing, qty),
    quantityAvailable: product.QuantityAvailable ?? undefined,
    productUrl: product.ProductUrl ?? undefined,
    datasheetUrl,
    digiKeyPartNumber: dkPartNumber,
    weightKg,
  };
}
