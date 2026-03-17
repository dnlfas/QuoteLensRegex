import { NextRequest, NextResponse } from "next/server";
import { fetchDigiKeyPart, fetchDigiKeyDatasheetUrl } from "@/lib/digikey/client";
import { fetchNexarPart } from "@/lib/nexar/client";
import pdfParse from "pdf-parse";

/**
 * Attempt to extract component weight from a datasheet PDF using regex.
 * Looks for patterns like "Weight: 1.5 g", "Unit Weight 0.5g", "2.3 grams", etc.
 * Returns weight in kg, or null if not found.
 */
async function extractWeightFromDatasheet(datasheetUrl: string): Promise<number | null> {
  const pdfResp = await fetch(datasheetUrl, { signal: AbortSignal.timeout(10_000) });
  if (!pdfResp.ok) return null;
  const pdfBytes = await pdfResp.arrayBuffer();

  let text: string;
  try {
    const parsed = await pdfParse(Buffer.from(pdfBytes));
    text = parsed.text;
  } catch {
    return null;
  }

  // Match patterns like "Weight: 1.5 g", "Unit Weight 0.50 g", "weight=2.3g", "1500 mg", etc.
  const patterns = [
    /(?:unit\s+)?weight[:\s=]+([0-9]+(?:\.[0-9]+)?)\s*(kg|g|mg|lb|oz)/i,
    /([0-9]+(?:\.[0-9]+)?)\s*(kg|g|mg)\s+(?:typical\s+)?weight/i,
  ];

  for (const re of patterns) {
    const m = text.match(re);
    if (!m) continue;
    const value = parseFloat(m[1]);
    const unit = m[2].toLowerCase();
    if (isNaN(value) || value <= 0) continue;
    if (unit === "kg") return value;
    if (unit === "g")  return value / 1000;
    if (unit === "mg") return value / 1_000_000;
    if (unit === "lb") return value * 0.453592;
    if (unit === "oz") return value * 0.0283495;
  }
  return null;
}

export async function POST(req: NextRequest) {
  const { mpn } = await req.json();

  if (!mpn || typeof mpn !== "string") {
    return NextResponse.json({ error: "MPN required" }, { status: 400 });
  }

  // 1. Try Digi-Key Parameters (fast, no extra API call)
  const dkId = process.env.DIGIKEY_CLIENT_ID;
  const dkSecret = process.env.DIGIKEY_CLIENT_SECRET;
  let datasheetUrl: string | undefined;

  if (dkId && dkSecret) {
    try {
      const data = await fetchDigiKeyPart(mpn, dkId, dkSecret);
      console.log(`[part-weight] DK for ${mpn}: weightKg=${data?.weightKg ?? null} datasheet=${data?.datasheetUrl ?? "null"}`);
      datasheetUrl = data?.datasheetUrl;

      if (!datasheetUrl && data?.digiKeyPartNumber) {
        try {
          datasheetUrl = await fetchDigiKeyDatasheetUrl(data.digiKeyPartNumber, dkId, dkSecret);
        } catch (err) {
          console.warn("[part-weight] DK product details failed:", err);
        }
      }

      if (data?.weightKg != null) {
        return NextResponse.json({ weightKg: data.weightKg, datasheetUrl, source: "digikey-params" });
      }
    } catch (err) {
      console.warn("[part-weight] DK failed:", err);
    }
  }

  // 2. Try extracting weight from the datasheet PDF via regex
  if (datasheetUrl) {
    try {
      const weightKg = await extractWeightFromDatasheet(datasheetUrl);
      console.log(`[part-weight] datasheet weight for ${mpn}:`, weightKg);
      if (weightKg != null) {
        return NextResponse.json({ weightKg, datasheetUrl, source: "datasheet" });
      }
    } catch (err) {
      console.warn("[part-weight] datasheet extraction failed:", err);
    }
  }

  // 3. Fall back to Nexar specs
  const nexarId = process.env.NEXAR_CLIENT_ID;
  const nexarSecret = process.env.NEXAR_CLIENT_SECRET;
  if (nexarId && nexarSecret) {
    try {
      const data = await fetchNexarPart(mpn, nexarId, nexarSecret);
      if (data?.weightKg != null) {
        return NextResponse.json({ weightKg: data.weightKg, datasheetUrl, source: "nexar" });
      }
    } catch (err) {
      console.warn("[part-weight] Nexar failed:", err);
    }
  }

  return NextResponse.json({ weightKg: null, datasheetUrl });
}
