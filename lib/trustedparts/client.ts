const TRUSTEDPARTS_API_URL = "https://api.trustedparts.com/v2/search";

const PREFERRED_DISTRIBUTORS = new Set([
  "digi-key",
  "digikey",
  "mouser",
  "tti",
  "avnet",
  "farnell",
  "newark",
  "arrow",
  "verical",
  "powell",
  "onlinecomponents",
  "online components",
  "master electronics",
  "quest components",
]);

export interface TrustedPartsResult {
  mpn: string;
  manufacturer?: string;
  medianPrice?: number;
  totalStock?: number;
  imageUrl?: string;
  datasheetUrl?: string;
  bestAuthPrice?: number;
  bestAuthDistributor?: string;
  bestAuthStock?: number;
}

type TPPrice = {
  Quantity?: number | null;
  Amount?: number | null;
};

type TPDistributorResult = {
  Stock?: { QuantityOnHand?: number | null };
  Links?: Array<{ Type?: string | null; Url?: string | null }>;
  Pricing?: {
    CurrencyCode?: string | null;
    Prices?: TPPrice[];
  };
};

type TPDistributor = {
  Name?: string | null;
  DistributorResults?: TPDistributorResult[];
};

type TPPartResult = {
  PartNumber?: string | null;
  Manufacturer?: string | null;
  Distributors?: TPDistributor[];
};

function findBestPrice(
  distributors: TPDistributor[],
  qty: number
): { price: number; name: string; stock: number } | undefined {
  let best: { price: number; name: string; stock: number } | undefined;

  for (const dist of distributors) {
    const name = dist.Name ?? "";
    if (!PREFERRED_DISTRIBUTORS.has(name.toLowerCase())) continue;

    const results = dist.DistributorResults ?? [];
    const stock = results.reduce(
      (sum, r) => sum + (r.Stock?.QuantityOnHand ?? 0),
      0
    );
    if (stock < qty) continue;

    for (const result of results) {
      const pricing = result.Pricing;
      if (!pricing) continue;
      if (pricing.CurrencyCode?.toUpperCase() !== "USD") continue;

      const applicable = (pricing.Prices ?? []).filter(
        (p) => p.Quantity != null && p.Amount != null && p.Quantity <= qty
      );
      if (applicable.length === 0) continue;

      // Highest quantity bracket that fits = best price for that qty
      applicable.sort((a, b) => (b.Quantity ?? 0) - (a.Quantity ?? 0));
      const p = applicable[0].Amount!;
      if (!best || p < best.price) {
        best = { price: p, name, stock };
      }
    }
  }

  return best;
}

export async function fetchTrustedPartsPart(
  mpn: string,
  companyId: string,
  apiKey: string,
  qty = 1
): Promise<TrustedPartsResult | null> {
  const resp = await fetch(TRUSTEDPARTS_API_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      CompanyId: companyId,
      ApiKey: apiKey,
      Queries: [{ SearchToken: mpn }],
      CurrencyCode: "USD",
      CountryCode: "US",
      ExactMatch: true,
      IsCrawler: false,
    }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`TrustedParts API error: ${resp.status} ${body}`);
  }

  const json = await resp.json();

  if (json?.ErrorMessage) {
    throw new Error(`TrustedParts: ${json.ErrorMessage}`);
  }

  const partResult: TPPartResult | undefined = json?.PartResults?.[0];
  if (!partResult) return null;

  const distributors: TPDistributor[] = partResult.Distributors ?? [];

  const totalStock = distributors.reduce(
    (sum, dist) =>
      sum +
      (dist.DistributorResults ?? []).reduce(
        (s, r) => s + (r.Stock?.QuantityOnHand ?? 0),
        0
      ),
    0
  );

  // Find first datasheet link across all distributors
  let datasheetUrl: string | undefined;
  outer: for (const dist of distributors) {
    for (const result of dist.DistributorResults ?? []) {
      const link = (result.Links ?? []).find(
        (l) => l.Type?.toLowerCase() === "datasheet" && l.Url
      );
      if (link?.Url) {
        datasheetUrl = link.Url;
        break outer;
      }
    }
  }

  const authBest = findBestPrice(distributors, qty);

  return {
    mpn: partResult.PartNumber ?? mpn,
    manufacturer: partResult.Manufacturer ?? undefined,
    totalStock,
    datasheetUrl,
    bestAuthPrice: authBest?.price,
    bestAuthDistributor: authBest?.name,
    bestAuthStock: authBest?.stock,
  };
}
