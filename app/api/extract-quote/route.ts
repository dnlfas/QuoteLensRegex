import { NextRequest, NextResponse } from "next/server";
import { generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";
import ExcelJS from "exceljs";
import MsgReader from "@kenjiuno/msgreader";
import { simpleParser } from "mailparser";
import { EXTRACTION_SYSTEM_PROMPT } from "@/lib/ai/systemPrompt";
import { normalizeSupplierName } from "@/lib/suppliers";

const LineItemSchema = z.object({
  mpn: z.string().describe("Manufacturer Part Number exactly as the supplier wrote it"),
  mfg: z.string().optional().describe("Manufacturer name if present in the source"),
  qty: z.number().optional().describe("Quantity break for this price point"),
  unitPrice: z.number().optional().describe("Unit price in the quoted currency; omit if no price or no stock available"),
  currency: z
    .enum(["USD", "EUR", "CNY", "GBP", "JPY", "HKD"])
    .default("USD")
    .describe("Currency code"),
  condition: z
    .enum(["New", "Refurbished", "Unknown"])
    .default("New")
    .describe("Part condition — default New unless explicitly stated otherwise"),
  dateCode: z.string().optional().describe("Date code exactly as written"),
  leadTime: z.string().optional().describe("Lead time exactly as written"),
  comments: z.string().optional().describe("Any additional notes for this line item"),
});

const ExtractionSchema = z.object({
  supplierName: z
    .string()
    .optional()
    .describe("Supplier company name if detectable from the content"),
  supplierCountry: z
    .string()
    .optional()
    .describe("Supplier's country of origin (e.g. 'China', 'Taiwan', 'USA', 'Germany'). Detect from email domain (.cn, .tw, .de), address, phone country code, currency CNY/HKD, or company name clues. Omit if unknown."),
  items: z
    .array(LineItemSchema)
    .describe(
      "One entry per distinct line item. Create separate entries for the same MPN if it appears with different date codes, conditions, or quantity breaks."
    ),
});

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const text = formData.get("text") as string | null;
    const file = formData.get("file") as File | null;

    let content = text?.trim() ?? "";

    if (file) {
      const nameLower = file.name.toLowerCase();

      if (nameLower.endsWith(".xlsx") || nameLower.endsWith(".xls")) {
        // Excel: parse with ExcelJS and convert to tab-separated text
        const arrayBuffer = await file.arrayBuffer();
        const wb = new ExcelJS.Workbook();
        await wb.xlsx.load(arrayBuffer as Buffer);
        const lines: string[] = [];
        wb.eachSheet((sheet) => {
          sheet.eachRow((row) => {
            const values = (row.values as (ExcelJS.CellValue | null)[]).slice(1);
            lines.push(values.map((v) => (v == null ? "" : String(v))).join("\t"));
          });
          lines.push("");
        });
        content = lines.join("\n");
      } else if (nameLower.endsWith(".pdf") || file.type === "application/pdf") {
        // PDF: send as a native document so Claude can read tables and layouts
        const pdfBytes = await file.arrayBuffer();
        const { object } = await generateObject({
          model: anthropic("claude-sonnet-4-6"),
          schema: ExtractionSchema,
          system: EXTRACTION_SYSTEM_PROMPT,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "file",
                  data: new Uint8Array(pdfBytes),
                  mimeType: "application/pdf",
                },
                {
                  type: "text",
                  text: "Extract all quote line items from this supplier document.",
                },
              ],
            },
          ],
          maxTokens: 16384,
        });
        return NextResponse.json({
          ...object,
          supplierName: normalizeSupplierName(object.supplierName),
        });
      } else if (nameLower.endsWith(".msg")) {
        // Outlook .msg — parse with MsgReader to get clean subject + body
        const buf = await file.arrayBuffer();
        const reader = new MsgReader(buf);
        const msg = reader.getFileData();
        const parts: string[] = [];
        if (msg.subject) parts.push(`Subject: ${msg.subject}`);
        if (msg.senderName) parts.push(`From: ${msg.senderName}`);
        if (msg.body) parts.push(msg.body);
        content = parts.join("\n\n");
      } else if (nameLower.endsWith(".eml")) {
        // EML: parse MIME structure to extract body + any attachments
        const emailText = await file.text();
        const parsed = await simpleParser(emailText);

        const excelAtt = parsed.attachments?.find((a) =>
          /\.(xlsx|xls)$/i.test(a.filename ?? "")
        );
        const pdfAtt = parsed.attachments?.find((a) =>
          /\.pdf$/i.test(a.filename ?? "")
        );

        // Sender display name as fallback for supplier detection
        const senderName = parsed.from?.value?.[0]?.name?.trim() ||
          parsed.from?.text?.split("<")[0]?.trim() || undefined;

        const header = [
          parsed.from?.text ? `From: ${parsed.from.text}` : "",
          parsed.subject ? `Subject: ${parsed.subject}` : "",
        ].filter(Boolean).join("\n");

        if (excelAtt) {
          // Process the attached Excel file, include email header for supplier detection
          const wb = new ExcelJS.Workbook();
          await wb.xlsx.load(excelAtt.content as Buffer);
          const lines: string[] = [];
          wb.eachSheet((sheet) => {
            sheet.eachRow((row) => {
              const vals = (row.values as (ExcelJS.CellValue | null)[]).slice(1);
              lines.push(vals.map((v) => (v == null ? "" : String(v))).join("\t"));
            });
            lines.push("");
          });
          content = header + `\n[Attached Excel: ${excelAtt.filename}]\n\n` + lines.join("\n");
        } else if (pdfAtt) {
          // PDF attachment: send natively to Claude + email header for supplier detection
          const { object } = await generateObject({
            model: anthropic("claude-sonnet-4-6"),
            schema: ExtractionSchema,
            system: EXTRACTION_SYSTEM_PROMPT,
            messages: [
              {
                role: "user",
                content: [
                  { type: "text", text: header ? `Email context:\n${header}\n\n` : "" },
                  {
                    type: "file",
                    data: new Uint8Array(pdfAtt.content),
                    mimeType: "application/pdf",
                  },
                  {
                    type: "text",
                    text: "Extract all quote line items from this attached supplier PDF.",
                  },
                ],
              },
            ],
            maxTokens: 16384,
          });
          // Fall back to email sender name if Claude didn't detect a supplier, then normalize
          return NextResponse.json({
            ...object,
            supplierName: normalizeSupplierName(object.supplierName || senderName),
          });
        } else {
          content = header + "\n\n" + (parsed.text ?? parsed.html ?? "");
        }
      } else {
        // Text-based files (TXT, CSV, HTML)
        content = await file.text();
      }
    }

    if (!content) {
      return NextResponse.json({ error: "No content provided" }, { status: 400 });
    }

    const { object } = await generateObject({
      model: anthropic("claude-sonnet-4-6"),
      schema: ExtractionSchema,
      system: EXTRACTION_SYSTEM_PROMPT,
      prompt: `Extract all quote line items from the following supplier communication:\n\n${content}`,
      maxTokens: 16384,
    });

    return NextResponse.json({
      ...object,
      supplierName: normalizeSupplierName(object.supplierName),
    });
  } catch (err) {
    console.error("[extract-quote]", err);
    return NextResponse.json(
      { error: "Extraction failed", detail: String(err) },
      { status: 500 }
    );
  }
}
