import { NextRequest, NextResponse } from "next/server";
import { generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";

// 1 ILS ≈ 0.3189 USD (March 3, 2026 — source: Yahoo Finance)
const ILS_TO_USD = 0.3189;

const DhlRatesSchema = z.object({
  rates: z
    .array(
      z.object({
        weightKg: z
          .number()
          .describe("Upper weight limit of this bracket in kilograms"),
        zones: z
          .record(z.string(), z.number())
          .describe(
            "Map of zone identifier to ILS price as printed in the table"
          ),
      })
    )
    .describe("All weight/rate brackets from the GOODS rows, sorted by weightKg ascending"),
  countryZoneMap: z
    .record(z.string(), z.string())
    .optional()
    .describe(
      "Country-to-zone mapping extracted from the zone reference table (if present). Key = country name as written in the table, value = zone identifier matching the rate table columns (e.g. {\"China\": \"B\", \"USA\": \"C\"}). Include one entry per country listed."
    ),
});

const SYSTEM_PROMPT = `You are a shipping rate extraction assistant specialising in DHL pricelist PDFs.

Target section: "DHL EXPRESS WORLDWIDE IMPORT"
Target tier: "Goods" (also labelled "Merchandise" or "Non-documents") — NOT "Documents".

Rules:
- Locate the table that belongs to the "DHL EXPRESS WORLDWIDE IMPORT" service.
- Within that table extract ONLY the rows that correspond to goods/merchandise shipments.
  Skip any rows labelled "Documents" or "Docs".
- Extract ALL weight brackets and ALL zone columns present in the goods table.
- Weight values must be the upper bound of each bracket in kilograms, as a plain number (e.g. 0.5, 1, 1.5, 2).
- Zone keys must match the column headers exactly as they appear in the table (e.g. "1", "2", "C", "D").
- Prices are in Israeli New Shekel (ILS) — return the raw ILS numeric values as printed; do NOT convert.
- Ignore surcharges, fuel fees, VAT, and any supplementary charge rows.
- If a cell is blank or marked N/A, omit that zone from that weight bracket.
- Also look for a zone reference / country list table (often titled "Zone Reference", "מדינות", or similar). If found, extract it as countryZoneMap: for each country listed under a zone, add an entry {countryName: zoneCode}. Zone codes must match the rate table column headers exactly.`;

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;

    if (!file) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 });
    }

    const mimeType = file.type || "application/pdf";
    const buffer = Buffer.from(await file.arrayBuffer());

    const { object } = await generateObject({
      model: anthropic("claude-sonnet-4-6"),
      schema: DhlRatesSchema,
      system: SYSTEM_PROMPT,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "file",
              data: buffer,
              mimeType: mimeType as "application/pdf",
            },
            {
              type: "text",
              text: 'Extract the goods rate table from the "DHL EXPRESS WORLDWIDE IMPORT" section. Return all weight brackets and all zone columns with their ILS prices.',
            },
          ],
        },
      ],
      maxTokens: 8192,
    });

    // Convert ILS → USD before returning so the landed cost calculator works correctly
    const ratesInUsd = object.rates.map((row) => ({
      weightKg: row.weightKg,
      zones: Object.fromEntries(
        Object.entries(row.zones).map(([zone, ils]) => [
          zone,
          parseFloat((ils * ILS_TO_USD).toFixed(4)),
        ])
      ),
    }));

    return NextResponse.json({ rates: ratesInUsd, countryZoneMap: object.countryZoneMap ?? {} });
  } catch (err) {
    console.error("[extract-dhl]", err);
    return NextResponse.json(
      { error: "Extraction failed", detail: String(err) },
      { status: 500 }
    );
  }
}
