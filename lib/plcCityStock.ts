import path from "path";
import ExcelJS from "exceljs";

export interface PlcCityEntry {
  manufacturer: string;
  mpn: string;
  altMpn: string;
  condition: string;
  quantity: number;
  priceEur: number | null;
  priceUsd: number | null;
  url: string;
}

let cache: PlcCityEntry[] | null = null;

export function clearPlcCityCache() { cache = null; }

function normalize(s: string): string {
  return s.trim().toUpperCase().replace(/[\s\-]/g, "");
}

async function loadStock(): Promise<PlcCityEntry[]> {
  if (cache) return cache;
  const filePath = path.join(process.cwd(), "data", "plc-city-stock.xlsx");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const ws = wb.worksheets[0];

  // Find header row — look for a cell containing exactly "MPN"
  let headerRow = 1;
  ws.eachRow((row, rowNum) => {
    const vals = (row.values as (string | null)[]).map((v) =>
      typeof v === "string" ? v.trim().toUpperCase() : ""
    );
    if (vals.includes("MPN")) { headerRow = rowNum; }
  });

  const rawH = ws.getRow(headerRow).values as (string | null | undefined)[];
  const headers = Array.from({ length: rawH.length }, (_, i) =>
    typeof rawH[i] === "string" ? (rawH[i] as string).trim().toLowerCase() : ""
  );

  const col = (name: string) => headers.findIndex((h) => h === name);
  const colIncludes = (name: string) => headers.findIndex((h) => h.includes(name));
  const iMfr  = colIncludes("manufacturer");
  const iMpn  = col("mpn");
  const iAlt  = colIncludes("alternative");
  const iCond = colIncludes("condition");
  const iQty  = colIncludes("quantity");
  const iEur  = colIncludes("eur");
  const iUsd  = colIncludes("usd");
  const iUrl  = colIncludes("webshop");

  const entries: PlcCityEntry[] = [];
  ws.eachRow((row, rowNum) => {
    if (rowNum <= headerRow) return;
    const v = row.values as (string | number | null)[];
    const mpn = String(v[iMpn] ?? "").trim();
    if (!mpn) return;
    const parseNum = (x: string | number | null) => {
      const n = parseFloat(String(x ?? "").replace(",", "."));
      return isNaN(n) ? null : n;
    };
    entries.push({
      manufacturer: String(v[iMfr] ?? "").trim(),
      mpn,
      altMpn: String(v[iAlt] ?? "").trim(),
      condition: String(v[iCond] ?? "").trim(),
      quantity: parseInt(String(v[iQty] ?? "0"), 10) || 0,
      priceEur: parseNum(v[iEur] as string | number | null),
      priceUsd: parseNum(v[iUsd] as string | number | null),
      url: String(v[iUrl] ?? "").trim(),
    });
  });

  cache = entries;
  return entries;
}

const EUR_TO_USD = 1.08;

export async function lookupPlcCity(
  mpn: string
): Promise<{ price: number | null; inStock: boolean; stockQty?: number; url: string } | null> {
  let entries: PlcCityEntry[];
  try {
    entries = await loadStock();
  } catch {
    return null;
  }
  const key = normalize(mpn);
  const match = entries.find(
    (e) => normalize(e.mpn) === key || normalize(e.altMpn) === key
  );
  if (!match) return null;
  const priceUsd =
    match.priceUsd ?? (match.priceEur != null ? match.priceEur * EUR_TO_USD : null);
  const url = match.url || `https://www.plc-city.com/shop/en/${mpn.toLowerCase()}.html`;
  return {
    price: priceUsd != null ? Math.round(priceUsd * 100) / 100 : null,
    inStock: match.quantity > 0,
    stockQty: match.quantity > 0 ? match.quantity : undefined,
    url,
  };
}
