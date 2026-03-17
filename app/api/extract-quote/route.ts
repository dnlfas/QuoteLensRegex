import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import MsgReader from "@kenjiuno/msgreader";
import { simpleParser } from "mailparser";
import { normalizeSupplierName } from "@/lib/suppliers";
import pdfParse from "pdf-parse";

// ── Types ────────────────────────────────────────────────────────────────────

interface LineItem {
  mpn: string;
  mfg?: string;
  qty?: number;
  unitPrice?: number;
  currency: string;
  condition: string;
  dateCode?: string;
  leadTime?: string;
  comments?: string;
}

interface ExtractionResult {
  supplierName?: string;
  supplierCountry?: string;
  items: LineItem[];
}

// ── Column header patterns ───────────────────────────────────────────────────

const COL_KEYS = ["mpn", "mfg", "qty", "unitPrice", "currency", "condition", "leadTime", "dateCode", "comments"] as const;
type ColKey = typeof COL_KEYS[number];

const COL_PATTERNS: Record<ColKey, RegExp> = {
  mpn:       /^(mpn|mfr\.?\s*part|manufacturer\s*part|part\s*no\.?|part\s*number|catalog\s*(no\.?|number)?|item\s*(no\.?|number)?|p\/n|pn)$/i,
  mfg:       /^(mfg|manufacturer|brand|make|mfr)$/i,
  qty:       /^(qty|quantity|pcs|pieces|moq|order\s*qty)$/i,
  unitPrice: /^(unit\s*price|unit\s*cost|price\s*(each|\/ea|\/pc)?|cost(\s*(each|\/ea))?|each|ea|u\.?price|up)$/i,
  currency:  /^(currency|cur\.?|curr\.?)$/i,
  condition: /^(condition|quality|cond\.?|status|grade)$/i,
  leadTime:  /^(lead\s*time|lt|delivery|lead|l\/t)$/i,
  dateCode:  /^(date\s*code|d\.?c\.?|year\s*code|yc|date)$/i,
  comments:  /^(comments?|remarks?|notes?|description|memo)$/i,
};

// ── Helpers ──────────────────────────────────────────────────────────────────

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value;
  if (v == null) return "";
  if (typeof v === "object" && "richText" in (v as object))
    return ((v as ExcelJS.RichText).richText ?? []).map((r) => r.text).join("").trim();
  if (typeof v === "object" && "result" in (v as object))
    return String((v as ExcelJS.CellFormulaValue).result ?? "").trim();
  return String(v).trim();
}

function parseNum(s: string): number | undefined {
  const n = parseFloat(s.replace(/[,$€£¥\s]/g, "").replace(/[a-z]+$/i, ""));
  return isNaN(n) ? undefined : n;
}

const SKIP_WORDS = new Set([
  "new", "yes", "no", "n/a", "na", "none", "qty", "pcs", "unit", "price",
  "true", "false", "description", "part", "item", "comment", "lead", "date",
  "code", "condition", "quantity", "total", "amount",
]);

function looksLikeMpn(s: string): boolean {
  if (!s || s.length < 3 || s.length > 50) return false;
  if (SKIP_WORDS.has(s.toLowerCase())) return false;
  if (/^[\d.,\s$€£¥%+-]+$/.test(s)) return false;
  if (!/[A-Za-z]/.test(s)) return false;
  // Real MPNs always contain at least one digit (e.g. TMP47P202VM, LM358N)
  // This rejects generic words: MFG, BTS, Kind, Noa, PCS, etc.
  if (!/[0-9]/.test(s)) return false;
  return true;
}

function detectCondition(s: string): "New" | "Refurbished" | "Unknown" {
  if (/refurb|used|second|surplus|pull/i.test(s)) return "Refurbished";
  if (/unknown|untested/i.test(s)) return "Unknown";
  return "New";
}

const KNOWN_COUNTRIES: [RegExp, string][] = [
  [/\.cn\b|china|shenzhen|guangzhou|beijing|shanghai|guangdong/i, "China"],
  [/\.tw\b|taiwan|taipei/i, "Taiwan"],
  [/\.de\b|germany|deutschland/i, "Germany"],
  [/\.uk\b|united\s*kingdom|england/i, "UK"],
  [/\.hk\b|hong\s*kong/i, "Hong Kong"],
  [/\.il\b|israel/i, "Israel"],
  [/\.us\b|united\s*states|usa\b/i, "USA"],
  [/\.jp\b|japan/i, "Japan"],
  [/\.kr\b|korea/i, "South Korea"],
];

function detectCountry(text: string): string | undefined {
  for (const [re, country] of KNOWN_COUNTRIES) {
    if (re.test(text)) return country;
  }
  return undefined;
}

// ── Excel extraction ─────────────────────────────────────────────────────────

type ColMap = Partial<Record<ColKey, number>>;

function detectHeaderRow(sheet: ExcelJS.Worksheet): { rowNum: number; colMap: ColMap } | null {
  let best: { rowNum: number; colMap: ColMap; score: number } | null = null;
  sheet.eachRow({ includeEmpty: false }, (row, rowNum) => {
    if (rowNum > 30) return;
    const map: ColMap = {};
    let score = 0;
    row.eachCell({ includeEmpty: false }, (cell, colNum) => {
      const text = cellText(cell).trim();
      for (const key of COL_KEYS) {
        if (COL_PATTERNS[key].test(text) && map[key] == null) {
          map[key] = colNum;
          score++;
        }
      }
    });
    if (map.mpn && score >= 2) {
      if (!best || score > best.score) best = { rowNum, colMap: map, score };
    }
  });
  return best ? { rowNum: best.rowNum, colMap: best.colMap } : null;
}

async function extractFromExcel(
  buffer: Buffer | ArrayBuffer
): Promise<{ items: LineItem[]; supplierName?: string }> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as Buffer);

  const items: LineItem[] = [];
  let supplierName: string | undefined;

  wb.eachSheet((sheet) => {
    const header = detectHeaderRow(sheet);
    if (!header) return;
    const { rowNum: headerRowNum, colMap } = header;

    // Look for supplier name in rows above the header
    if (!supplierName) {
      for (let r = 1; r < headerRowNum; r++) {
        const row = sheet.getRow(r);
        const texts: string[] = [];
        row.eachCell({ includeEmpty: false }, (cell) => {
          const t = cellText(cell).trim();
          if (t.length > 2 && t.length < 80) texts.push(t);
        });
        if (texts.length === 1) { supplierName = texts[0]; break; }
      }
    }

    sheet.eachRow({ includeEmpty: true }, (row, rowNum) => {
      if (rowNum <= headerRowNum) return;
      const mpnRaw = cellText(row.getCell(colMap.mpn!)).trim();
      if (!mpnRaw || !looksLikeMpn(mpnRaw)) return;

      const item: LineItem = { mpn: mpnRaw, currency: "USD", condition: "New" };
      if (colMap.mfg) item.mfg = cellText(row.getCell(colMap.mfg)).trim() || undefined;
      if (colMap.qty) item.qty = parseNum(cellText(row.getCell(colMap.qty)));
      if (colMap.unitPrice) item.unitPrice = parseNum(cellText(row.getCell(colMap.unitPrice)));
      if (colMap.currency) {
        const cur = cellText(row.getCell(colMap.currency)).trim().toUpperCase();
        if (["USD", "EUR", "CNY", "GBP", "JPY", "HKD"].includes(cur)) item.currency = cur;
      }
      if (colMap.condition) item.condition = detectCondition(cellText(row.getCell(colMap.condition)));
      if (colMap.leadTime) item.leadTime = cellText(row.getCell(colMap.leadTime)).trim() || undefined;
      if (colMap.dateCode) item.dateCode = cellText(row.getCell(colMap.dateCode)).trim() || undefined;
      if (colMap.comments) item.comments = cellText(row.getCell(colMap.comments)).trim() || undefined;
      items.push(item);
    });
  });

  return { items, supplierName };
}

// ── Text / tabular extraction ─────────────────────────────────────────────────

function extractFromText(text: string): ExtractionResult {
  const items: LineItem[] = [];
  let supplierName: string | undefined;
  const supplierCountry = detectCountry(text);

  const fromMatch = text.match(/^From:\s*(.+)/im);
  if (fromMatch) {
    const name = fromMatch[1].match(/^([^<@,\n]+?)\s*(?:<|$)/)?.[1]?.trim();
    if (name) supplierName = name;
  }

  const lines = text.split(/\r?\n/);

  // Strategy 1: find a header row then parse tabular data below it
  let headerIdx = -1;
  let colMap: Partial<Record<ColKey, number>> = {};
  let delimiter = "\t";

  for (let i = 0; i < Math.min(lines.length, 30); i++) {
    const lower = lines[i].toLowerCase();
    if (!/(mpn|part\s*no|part\s*number|mfr\s*part|catalog\s*no)/.test(lower)) continue;
    delimiter = lines[i].includes("\t") ? "\t" : lines[i].includes("|") ? "|" : ",";
    const headers = lines[i].split(delimiter).map((h) => h.trim());
    for (const key of COL_KEYS) {
      const idx = headers.findIndex((h) => COL_PATTERNS[key].test(h));
      if (idx >= 0) colMap[key] = idx;
    }
    if (colMap.mpn != null) { headerIdx = i; break; }
  }

  // Only use Strategy 1 if the table has a price column — otherwise it's likely
  // the original RFQ (quoted in a reply) which has no prices, not a supplier quote.
  const strategy1Valid = headerIdx >= 0 && colMap.mpn != null && colMap.unitPrice != null;

  if (strategy1Valid) {
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const cells = lines[i].split(delimiter).map((s) => s.trim());
      const mpn = cells[colMap.mpn!];
      if (!mpn || !looksLikeMpn(mpn)) continue;

      const item: LineItem = { mpn, currency: "USD", condition: "New" };
      const get = (k: ColKey) => (colMap[k] != null ? cells[colMap[k]!] ?? "" : "");

      item.mfg = get("mfg") || undefined;
      item.qty = parseNum(get("qty"));
      item.unitPrice = parseNum(get("unitPrice"));
      const cur = get("currency").toUpperCase();
      if (["USD", "EUR", "CNY", "GBP", "JPY", "HKD"].includes(cur)) item.currency = cur;
      item.condition = detectCondition(get("condition"));
      item.leadTime = get("leadTime") || undefined;
      item.dateCode = get("dateCode") || undefined;
      item.comments = get("comments") || undefined;
      items.push(item);
    }
  } else {
    // Strategy 2: line-by-line scan for MPN + price pairs.
    // Require a price with a currency symbol OR a decimal (e.g. $2.80 or 2.8000)
    // to avoid capturing qty-only numbers like "20 PCS".
    const SALUTATION = /^(from|to|cc|subject|date|dear|regards|thank|sincerely|best|hello|hi|kind|cheers|br,)\b/i;
    const PRICE_RE = /[$€£¥]\s*\d{1,6}(?:\.\d{1,4})?|\d{1,6}(?:\.\d{1,4})?\s*(?:usd|eur|cny|gbp|jpy|hkd|rmb|yuan)\b|(?<!\d)\d{1,6}\.\d{1,4}(?!\d)/i;
    const MPN_RE = /\b([A-Z][A-Z0-9\-_/]{2,29})\b/g;
    const QTY_RE = /\b(\d{1,6})\s*(?:pcs?|pieces?|units?|ea)\b/i;

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || SALUTATION.test(trimmed)) continue;

      // Must have a parseable price on this line
      const priceM = PRICE_RE.exec(trimmed);
      if (!priceM) continue;
      const price = parseNum(priceM[0]);
      if (!price || price <= 0 || price > 100_000) continue;

      // Find first MPN token on the line
      MPN_RE.lastIndex = 0;
      let mpn: string | undefined;
      let m: RegExpExecArray | null;
      while ((m = MPN_RE.exec(trimmed)) !== null) {
        if (looksLikeMpn(m[1])) { mpn = m[1]; break; }
      }
      if (!mpn) continue;

      const qtyM = QTY_RE.exec(trimmed);
      const qty = qtyM ? parseInt(qtyM[1]) : undefined;

      const currSuffix = priceM[0].match(/(?:usd|eur|cny|gbp|jpy|hkd|rmb|yuan)$/i)?.[0]?.toUpperCase();
      const currency = currSuffix === "RMB" || currSuffix === "YUAN" ? "CNY" : (currSuffix ?? "USD");

      items.push({ mpn, qty, unitPrice: price, currency, condition: "New" });
    }
  }

  return { supplierName, supplierCountry, items };
}

// ── HTML → plain text ────────────────────────────────────────────────────────

function htmlToText(html: string): string {
  return html
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<td[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(parseInt(n)));
}

// ── Route handler ─────────────────────────────────────────────────────────────

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const text = formData.get("text") as string | null;
    const file = formData.get("file") as File | null;

    if (!file && text?.trim()) {
      const result = extractFromText(text.trim());
      return NextResponse.json({ ...result, supplierName: normalizeSupplierName(result.supplierName) });
    }

    if (!file) return NextResponse.json({ error: "No content provided" }, { status: 400 });

    const nameLower = file.name.toLowerCase();

    // Excel
    if (nameLower.endsWith(".xlsx") || nameLower.endsWith(".xls")) {
      const buf = await file.arrayBuffer();
      const { items, supplierName } = await extractFromExcel(buf);
      return NextResponse.json({
        supplierName: normalizeSupplierName(supplierName ?? file.name.replace(/\.[^.]+$/, "")),
        items,
      });
    }

    // PDF
    if (nameLower.endsWith(".pdf") || file.type === "application/pdf") {
      const buf = Buffer.from(await file.arrayBuffer());
      const parsed = await pdfParse(buf);
      const result = extractFromText(parsed.text);
      return NextResponse.json({
        ...result,
        supplierName: normalizeSupplierName(result.supplierName ?? file.name.replace(/\.[^.]+$/, "")),
      });
    }

    // Outlook MSG
    if (nameLower.endsWith(".msg")) {
      const buf = await file.arrayBuffer();
      const reader = new MsgReader(buf);
      const msg = reader.getFileData();
      const parts: string[] = [];
      if (msg.senderName) parts.push(`From: ${msg.senderName}`);
      if (msg.subject) parts.push(`Subject: ${msg.subject}`);
      if (msg.body) parts.push(/<[a-z]/i.test(msg.body) ? htmlToText(msg.body) : msg.body);
      const result = extractFromText(parts.join("\n\n"));
      return NextResponse.json({ ...result, supplierName: normalizeSupplierName(result.supplierName) });
    }

    // EML
    if (nameLower.endsWith(".eml")) {
      const emailText = await file.text();
      const parsed = await simpleParser(emailText);

      const senderName =
        parsed.from?.value?.[0]?.name?.trim() ||
        parsed.from?.text?.split("<")[0]?.trim();

      const header = [
        parsed.from?.text ? `From: ${parsed.from.text}` : "",
        parsed.subject ? `Subject: ${parsed.subject}` : "",
      ].filter(Boolean).join("\n");

      const excelAtt = parsed.attachments?.find((a) => /\.(xlsx|xls)$/i.test(a.filename ?? ""));
      if (excelAtt) {
        const { items, supplierName } = await extractFromExcel(excelAtt.content as Buffer);
        return NextResponse.json({ supplierName: normalizeSupplierName(supplierName ?? senderName), items });
      }

      const pdfAtt = parsed.attachments?.find((a) => /\.pdf$/i.test(a.filename ?? ""));
      if (pdfAtt) {
        const parsed2 = await pdfParse(pdfAtt.content as Buffer);
        const result = extractFromText(header + "\n\n" + parsed2.text);
        return NextResponse.json({ ...result, supplierName: normalizeSupplierName(result.supplierName ?? senderName) });
      }

      const body = parsed.text ?? (parsed.html ? htmlToText(parsed.html) : "");
      const result = extractFromText(header + "\n\n" + body);
      return NextResponse.json({ ...result, supplierName: normalizeSupplierName(result.supplierName ?? senderName) });
    }

    // CSV / plain text
    const content = await file.text();
    const result = extractFromText(content);
    return NextResponse.json({
      ...result,
      supplierName: normalizeSupplierName(result.supplierName ?? file.name.replace(/\.[^.]+$/, "")),
    });
  } catch (err) {
    console.error("[extract-quote]", err);
    return NextResponse.json({ error: "Extraction failed", detail: String(err) }, { status: 500 });
  }
}
