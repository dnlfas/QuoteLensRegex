import { NextRequest, NextResponse } from "next/server";
import { generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";
import { fetchDigiKeyPart, fetchDigiKeyDatasheetUrl } from "@/lib/digikey/client";
import { fetchNexarPart } from "@/lib/nexar/client";

const WeightSchema = z.object({
  weightGrams: z
    .number()
    .nullable()
    .describe(
      "Component weight in grams from the datasheet specifications table (look for 'Weight', 'Package Weight', 'Unit Weight'). Return null if not found."
    ),
});

async function extractWeightFromDatasheet(datasheetUrl: string): Promise<number | null> {
  const pdfResp = await fetch(datasheetUrl, { signal: AbortSignal.timeout(10_000) });
  if (!pdfResp.ok) return null;
  const pdfBytes = await pdfResp.arrayBuffer();

  const { object } = await generateObject({
    model: anthropic("claude-haiku-4-5-20251001"),
    schema: WeightSchema,
    messages: [
      {
        role: "user",
        content: [
          { type: "file", data: new Uint8Array(pdfBytes), mimeType: "application/pdf" },
          {
            type: "text",
            text: "Find the component weight in grams from the specifications table. Return null if not found.",
          },
        ],
      },
    ],
    maxTokens: 128,
  });

  if (object.weightGrams != null && object.weightGrams > 0) {
    return object.weightGrams / 1000; // convert to kg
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

      // Keyword search may return PrimaryDatasheet: null for some parts (e.g. Siemens PLCs).
      // Fall back to product details endpoint using the DigiKey part number.
      if (!datasheetUrl && data?.digiKeyPartNumber) {
        console.log(`[part-weight] DK keyword had no datasheet, trying product details for ${data.digiKeyPartNumber}`);
        try {
          datasheetUrl = await fetchDigiKeyDatasheetUrl(data.digiKeyPartNumber, dkId, dkSecret);
        } catch (err) {
          console.warn("[part-weight] DK product details failed:", err);
        }
      }
      console.log(`[part-weight] DK final datasheet URL for ${mpn}:`, datasheetUrl ?? "none");

      if (data?.weightKg != null) {
        return NextResponse.json({ weightKg: data.weightKg, datasheetUrl, source: "digikey-params" });
      }
    } catch (err) {
      console.warn("[part-weight] DK failed:", err);
    }
  }

  // 2. Try extracting weight from the datasheet PDF via Claude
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
