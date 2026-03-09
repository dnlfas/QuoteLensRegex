const NEXAR_TOKEN_URL = "https://identity.nexar.com/connect/token";
const NEXAR_API_URL = "https://api.nexar.com/graphql";

interface TokenCache {
  token: string;
  expiresAt: number;
}

// Store on globalThis so the cache survives Next.js HMR module reloads in dev.
const g = globalThis as typeof globalThis & {
  _nexarToken?: TokenCache;
  _nexarTokenPending?: Promise<string>;
};

async function getAccessToken(clientId: string, clientSecret: string): Promise<string> {
  if (g._nexarToken && Date.now() < g._nexarToken.expiresAt - 60_000) {
    return g._nexarToken.token;
  }

  // Deduplicate: if a token request is already in-flight, reuse it.
  if (g._nexarTokenPending) {
    return g._nexarTokenPending;
  }

  g._nexarTokenPending = (async () => {
    const resp = await fetch(NEXAR_TOKEN_URL, {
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
      throw new Error(`Nexar token error: ${resp.status} ${body}`);
    }

    const data = await resp.json();
    g._nexarToken = {
      token: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    };
    return g._nexarToken.token;
  })().finally(() => {
    g._nexarTokenPending = undefined;
  });

  return g._nexarTokenPending;
}

const PART_QUERY = `
  query QuoteLensSearch($mpn: String!) {
    supSearchMpn(q: $mpn, limit: 1) {
      results {
        part {
          mpn
          manufacturer { name }
          medianPrice1000 { price currency }
          sellers {
            company { name }
            offers {
              inventoryLevel
              prices { quantity price currency }
            }
          }
          bestImage { url }
          documentCollections {
            documents { url name }
          }
          specs {
            attribute { shortname }
            value
          }
        }
      }
    }
  }
`;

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

export interface NexarPartResult {
  mpn: string;
  manufacturer?: string;
  medianPrice?: number;
  totalStock?: number;
  imageUrl?: string;
  datasheetUrl?: string;
  bestAuthPrice?: number;
  bestAuthDistributor?: string;
  bestAuthStock?: number;
  weightKg?: number;
}

type NexarSpec = {
  attribute?: { shortname?: string };
  value?: string;
};

/** Parse component weight from Nexar specs. Returns kg, or undefined if not found. */
function parseWeightKg(specs: NexarSpec[]): number | undefined {
  const spec = specs.find((s) =>
    s.attribute?.shortname?.toLowerCase().includes("weight")
  );
  if (!spec?.value) return undefined;
  const raw = spec.value.trim().toLowerCase();
  const num = parseFloat(raw);
  if (isNaN(num) || num <= 0) return undefined;
  if (raw.includes("kg")) return num;
  if (raw.includes(" oz")) return num * 0.0283495;
  if (raw.includes(" lb")) return num * 0.453592;
  // Default unit in Nexar specs is grams
  return num / 1000;
}

type NexarSeller = {
  company?: { name: string };
  offers?: Array<{
    inventoryLevel?: number;
    prices?: Array<{ quantity: number; price: number; currency: string }>;
  }>;
};

function findBestPrice(
  sellers: NexarSeller[],
  qty: number
): { price: number; name: string; stock: number } | undefined {
  let best: { price: number; name: string; stock: number } | undefined;
  for (const seller of sellers) {
    const name = seller.company?.name ?? "";
    if (!PREFERRED_DISTRIBUTORS.has(name.toLowerCase())) continue;

    const stock = (seller.offers ?? []).reduce(
      (s, o) => s + (o.inventoryLevel ?? 0),
      0
    );
    if (stock < qty) continue; // skip if insufficient stock

    for (const offer of seller.offers ?? []) {
      const applicable = (offer.prices ?? []).filter(
        (p) => p.quantity <= qty && p.currency?.toUpperCase() === "USD"
      );
      if (applicable.length === 0) continue;
      // Highest quantity bracket that fits = best price for that qty
      applicable.sort((a, b) => b.quantity - a.quantity);
      const p = applicable[0].price;
      if (!best || p < best.price) {
        best = { price: p, name, stock };
      }
    }
  }
  return best;
}

export async function fetchNexarPart(
  mpn: string,
  clientId: string,
  clientSecret: string,
  qty = 1
): Promise<NexarPartResult | null> {
  const token = await getAccessToken(clientId, clientSecret);

  const resp = await fetch(NEXAR_API_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ query: PART_QUERY, variables: { mpn } }),
  });

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Nexar API error: ${resp.status} ${body}`);
  }

  const json = await resp.json();
  if (json?.errors?.[0]?.message) {
    throw new Error(`Nexar: ${json.errors[0].message}`);
  }
  const part = json?.data?.supSearchMpn?.results?.[0]?.part;
  if (!part) return null;

  const sellers: NexarSeller[] = part.sellers ?? [];

  const totalStock: number = sellers.reduce(
    (sum, seller) =>
      sum +
      (seller.offers ?? []).reduce(
        (s, o) => s + (o.inventoryLevel ?? 0),
        0
      ),
    0
  );

  const datasheetUrl =
    part.documentCollections?.[0]?.documents?.find(
      (d: { name: string; url: string }) =>
        d.name?.toLowerCase().includes("datasheet")
    )?.url ?? part.documentCollections?.[0]?.documents?.[0]?.url;

  const authBest = findBestPrice(sellers, qty);
  const weightKg = parseWeightKg(part.specs ?? []);

  return {
    mpn: part.mpn,
    manufacturer: part.manufacturer?.name,
    medianPrice: part.medianPrice1000?.price,
    totalStock,
    imageUrl: part.bestImage?.url,
    datasheetUrl,
    bestAuthPrice: authBest?.price,
    bestAuthDistributor: authBest?.name,
    bestAuthStock: authBest?.stock,
    weightKg,
  };
}
