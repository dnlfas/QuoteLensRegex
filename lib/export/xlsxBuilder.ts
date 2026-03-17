import ExcelJS from "exceljs";
import type { Quote, RequiredPart, MarketPrice } from "@/types";

const DK_COL = "Digi-Key";   // sentinel supplier name for DigiKey column
const MS_COL = "Mouser";     // sentinel supplier name for Mouser column
const WEB_COL = "Web Price"; // sentinel supplier name for web search column

export interface ExportData {
  parts: RequiredPart[];
  quotesByPartId: Record<number, Quote[]>;
  /** Digi-Key market prices keyed by MPN (uppercase). */
  digiKeyPrices?: Record<string, MarketPrice>;
  /** Mouser market prices keyed by MPN (uppercase). */
  mouserPrices?: Record<string, MarketPrice>;
  /** Web search avg prices keyed by MPN (uppercase). */
  webPrices?: Record<string, MarketPrice>;
}

// Distinct dark header colours + matching light sub-header tints (ARGB)
const SUPPLIER_PALETTE: Array<{ header: string; subHeader: string }> = [
  { header: "FF1565C0", subHeader: "FFBBDEFB" }, // blue
  { header: "FF2E7D32", subHeader: "FFC8E6C9" }, // green
  { header: "FF7B1FA2", subHeader: "FFE1BEE7" }, // purple
  { header: "FFE65100", subHeader: "FFFFE0B2" }, // orange
  { header: "FF00695C", subHeader: "FFB2DFDB" }, // teal
  { header: "FFC62828", subHeader: "FFFFCDD2" }, // red
  { header: "FF4527A0", subHeader: "FFD1C4E9" }, // deep purple
  { header: "FF5D4037", subHeader: "FFD7CCC8" }, // brown
];

// Fixed colours for the market sentinel columns
const DK_PALETTE  = { header: "FF1565C0", subHeader: "FFBBDEFB" }; // blue
const MS_PALETTE  = { header: "FF2E7D32", subHeader: "FFC8E6C9" }; // green
const WEB_PALETTE = { header: "FFE65100", subHeader: "FFFFE0B2" }; // orange

const SUB_HEADERS = [
  "Unit Price (USD)",
  "Condition",
  "Date Code",
  "Lead Time",
  "Comments",
];
const STATIC_COLS = 4; // MPN, MFG, Required Qty, Ordering from
const COLS_PER_SUPPLIER = SUB_HEADERS.length;

/**
 * Builds the audit workbook using ExcelJS.
 *
 * Layout:
 *   Row 1:  MPN | MFG | Req Qty | [Digi-Key×5] | [Mouser×5] | [SupplierA×5] | ...
 *   Row 2:  (span rows 1-2) | Unit Price | Condition | Date Code | Lead Time | Comments | ...
 *   Row 3+: Data
 */
export async function buildExportWorkbook(data: ExportData): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "QuoteLens";
  wb.created = new Date();

  const ws = wb.addWorksheet("QuoteLens Audit");

  const regularSuppliers = Array.from(
    new Set(
      Object.values(data.quotesByPartId)
        .flat()
        .map((q) => q.supplierName)
    )
  ).sort();

  const hasDK  = Object.values(data.digiKeyPrices  ?? {}).some((p) => p != null);
  const hasMS  = Object.values(data.mouserPrices   ?? {}).some((p) => p != null);
  const hasWeb = Object.values(data.webPrices      ?? {}).some((p) => p != null);

  // Sentinel columns first (only if they have data), then regular suppliers
  const allSuppliers: string[] = [
    ...(hasDK  ? [DK_COL]  : []),
    ...(hasMS  ? [MS_COL]  : []),
    ...(hasWeb ? [WEB_COL] : []),
    ...regularSuppliers,
  ];

  const totalCols = STATIC_COLS + allSuppliers.length * COLS_PER_SUPPLIER;

  // ── Column widths ──────────────────────────────────────────────────────────
  ws.getColumn(1).width = 22; // MPN
  ws.getColumn(2).width = 20; // MFG
  ws.getColumn(3).width = 12; // Req Qty
  ws.getColumn(4).width = 20; // Ordering from
  allSuppliers.forEach((_, si) => {
    [14, 12, 12, 14, 32].forEach((w, wi) => {
      ws.getColumn(STATIC_COLS + 1 + si * COLS_PER_SUPPLIER + wi).width = w;
    });
  });

  // ── Row 1: static headers + merged supplier names ──────────────────────────
  const headerValues: (string | null)[] = ["MPN", "MFG", "Required Qty", "Ordering from"];
  allSuppliers.forEach((s) => {
    headerValues.push(s);
    for (let i = 1; i < COLS_PER_SUPPLIER; i++) headerValues.push(null);
  });

  const headerRow = ws.addRow(headerValues);
  headerRow.height = 22;

  // Style static columns (navy)
  for (let c = 1; c <= STATIC_COLS; c++) {
    const cell = headerRow.getCell(c);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A5F" } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF7FB3D3" } },
      bottom: { style: "thin", color: { argb: "FF7FB3D3" } },
      left: { style: "thin", color: { argb: "FF7FB3D3" } },
      right: { style: "thin", color: { argb: "FF7FB3D3" } },
    };
  }

  // Merge supplier name cells horizontally across COLS_PER_SUPPLIER columns in row 1
  allSuppliers.forEach((_, si) => {
    const startCol = STATIC_COLS + 1 + si * COLS_PER_SUPPLIER;
    const endCol = startCol + COLS_PER_SUPPLIER - 1;
    ws.mergeCells(1, startCol, 1, endCol);
  });

  // Style each merged supplier header
  allSuppliers.forEach((supplier, si) => {
    const palette =
      supplier === DK_COL  ? DK_PALETTE :
      supplier === MS_COL  ? MS_PALETTE :
      supplier === WEB_COL ? WEB_PALETTE :
      SUPPLIER_PALETTE[(si - (hasDK ? 1 : 0) - (hasMS ? 1 : 0) - (hasWeb ? 1 : 0) + 1) % SUPPLIER_PALETTE.length];
    const startCol = STATIC_COLS + 1 + si * COLS_PER_SUPPLIER;
    const cell = ws.getCell(1, startCol);
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: palette.header } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FFFFFFFF" } },
      bottom: { style: "thin", color: { argb: "FFFFFFFF" } },
      left: { style: "thin", color: { argb: "FFFFFFFF" } },
      right: { style: "thin", color: { argb: "FFFFFFFF" } },
    };
  });

  // ── Row 2: sub-headers ─────────────────────────────────────────────────────
  const subHeaderValues: (string | null)[] = [null, null, null, null];
  allSuppliers.forEach(() => {
    SUB_HEADERS.forEach((h) => subHeaderValues.push(h));
  });

  const subHeaderRow = ws.addRow(subHeaderValues);
  subHeaderRow.height = 18;
  subHeaderRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
    if (colNum > totalCols) return;
    if (colNum > STATIC_COLS) {
      const si = Math.floor((colNum - STATIC_COLS - 1) / COLS_PER_SUPPLIER);
      const supplier = allSuppliers[si];
      const palette =
        supplier === DK_COL ? DK_PALETTE :
        supplier === MS_COL ? MS_PALETTE :
        SUPPLIER_PALETTE[(si - (hasDK ? 1 : 0) - (hasMS ? 1 : 0) + 1) % SUPPLIER_PALETTE.length];
      cell.font = { bold: true, size: 9, color: { argb: palette.header } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: palette.subHeader } };
      cell.alignment = { vertical: "middle", horizontal: "center" };
      cell.border = {
        top: { style: "thin", color: { argb: "FFCCCCCC" } },
        bottom: { style: "medium", color: { argb: palette.header } },
        left: { style: "thin", color: { argb: "FFCCCCCC" } },
        right: { style: "thin", color: { argb: "FFCCCCCC" } },
      };
    } else {
      // Static cols in sub-header row — add bottom border to close the merged header cell visually
      cell.border = {
        bottom: { style: "medium", color: { argb: "FF7FB3D3" } },
        left: { style: "thin", color: { argb: "FF7FB3D3" } },
        right: { style: "thin", color: { argb: "FF7FB3D3" } },
      };
    }
  });

  // Merge static col headers vertically across rows 1–2
  for (let c = 1; c <= STATIC_COLS; c++) {
    ws.mergeCells(1, c, 2, c);
  }

  // ── Rows 3+: Data ──────────────────────────────────────────────────────────
  let currentRow = 3;

  for (const part of data.parts) {
    const quotes = data.quotesByPartId[part.id!] ?? [];

    const bySupplier: Record<string, Quote[]> = {};
    for (const q of quotes) {
      if (!bySupplier[q.supplierName]) bySupplier[q.supplierName] = [];
      bySupplier[q.supplierName].push(q);
    }
    // Remove duplicate rows per supplier where unit price is identical
    for (const supplier of Object.keys(bySupplier)) {
      const seen = new Set<number>();
      bySupplier[supplier] = bySupplier[supplier].filter((q) => {
        const key = q.unitPrice ?? -1;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }

    const maxSubRows = Math.max(
      1,
      ...Object.values(bySupplier).map((qs) => qs.length)
    );

    // Find which supplier(s) have the best (lowest) price for this part
    const pricesPerSupplier: Array<{ supplier: string; price: number }> = [];
    for (const supplier of allSuppliers) {
      if (supplier === DK_COL) {
        const mp = data.digiKeyPrices?.[part.mpn.toUpperCase()];
        if (mp?.unitPrice) pricesPerSupplier.push({ supplier, price: mp.unitPrice });
      } else if (supplier === MS_COL) {
        const mp = data.mouserPrices?.[part.mpn.toUpperCase()];
        if (mp?.unitPrice) pricesPerSupplier.push({ supplier, price: mp.unitPrice });
      } else if (supplier === WEB_COL) {
        const mp = data.webPrices?.[part.mpn.toUpperCase()];
        if (mp?.unitPrice) pricesPerSupplier.push({ supplier, price: mp.unitPrice });
      } else {
        const q = (bySupplier[supplier] ?? [])[0];
        if (q && q.unitPriceUsd > 0) pricesPerSupplier.push({ supplier, price: q.unitPriceUsd });
      }
    }
    const minPrice = pricesPerSupplier.length > 0 ? Math.min(...pricesPerSupplier.map((p) => p.price)) : null;
    const bestSuppliers = new Set(pricesPerSupplier.filter((p) => p.price === minPrice).map((p) => p.supplier));

    const partStartRow = currentRow;

    for (let subRow = 0; subRow < maxSubRows; subRow++) {
      const rowValues: (string | number | null)[] = [];
      let webLinkCol = -1;
      let webLinkUrl: string | null = null;

      if (subRow === 0) {
        const orderingFrom = minPrice != null && bestSuppliers.size > 0
          ? [...bestSuppliers].map(s => `${s} ($${minPrice.toFixed(4)})`).join(", ")
          : "";
        rowValues.push(part.mpn, part.mfg, part.qty, orderingFrom);
      } else {
        rowValues.push(null, null, null, null);
      }

      for (const supplier of allSuppliers) {
        if (supplier === DK_COL) {
          const mp = data.digiKeyPrices?.[part.mpn.toUpperCase()];
          if (mp && subRow === 0) {
            rowValues.push(mp.unitPrice, "New", "", "", "Digi-Key");
          } else {
            for (let i = 0; i < COLS_PER_SUPPLIER; i++) rowValues.push(null);
          }
        } else if (supplier === MS_COL) {
          const mp = data.mouserPrices?.[part.mpn.toUpperCase()];
          if (mp && subRow === 0) {
            rowValues.push(mp.unitPrice, "New", "", "", "Mouser");
          } else {
            for (let i = 0; i < COLS_PER_SUPPLIER; i++) rowValues.push(null);
          }
        } else if (supplier === WEB_COL) {
          const mp = data.webPrices?.[part.mpn.toUpperCase()];
          if (mp && subRow === 0) {
            webLinkCol = STATIC_COLS + 1 + allSuppliers.indexOf(WEB_COL) * COLS_PER_SUPPLIER;
            webLinkUrl = mp.url ?? null;
            rowValues.push(mp.unitPrice, "", "", "", "Web avg");
          } else {
            for (let i = 0; i < COLS_PER_SUPPLIER; i++) rowValues.push(null);
          }
        } else {
          const supplierQuotes = bySupplier[supplier] ?? [];
          const q = supplierQuotes[subRow];
          if (q) {
            rowValues.push(
              q.unitPriceUsd,
              q.condition,
              q.dateCode ?? "",
              q.leadTime ?? "",
              q.comments ?? ""
            );
          } else {
            for (let i = 0; i < COLS_PER_SUPPLIER; i++) rowValues.push(null);
          }
        }
      }

      const dataRow = ws.addRow(rowValues);
      dataRow.height = 16;

      const isEven = (currentRow - 3) % 2 === 0;
      const thinBorder: Partial<ExcelJS.Border> = { style: "thin", color: { argb: "FFBBBBBB" } };
      dataRow.eachCell({ includeEmpty: true }, (cell, colNum) => {
        if (colNum > totalCols) return;
        // Alignment: MPN (col 1) left-aligned, everything else centered
        if (colNum === 1) {
          cell.alignment = { vertical: "middle", horizontal: "left" };
        } else {
          cell.alignment = { vertical: "middle", horizontal: "center" };
        }
        if (colNum <= STATIC_COLS) {
          if (colNum === 1) cell.font = { bold: true, color: { argb: "FF1E3A5F" } };
          cell.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: isEven ? "FFF0F4F8" : "FFFFFFFF" },
          };
        } else {
          const si = Math.floor((colNum - STATIC_COLS - 1) / COLS_PER_SUPPLIER);
          const supplier = allSuppliers[si];
          const palette =
            supplier === DK_COL ? DK_PALETTE :
            supplier === MS_COL ? MS_PALETTE :
            SUPPLIER_PALETTE[(si - (hasDK ? 1 : 0) - (hasMS ? 1 : 0) + 1) % SUPPLIER_PALETTE.length];
          const tint = bestSuppliers.has(supplier) ? palette.subHeader : "FFFFFFFF";
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: tint } };
        }
        if (typeof cell.value === "number" && colNum > STATIC_COLS) {
          cell.numFmt = '"$"#,##0.0000';
          cell.alignment = { horizontal: "right", vertical: "middle" };
        }
        cell.border = {
          top: thinBorder,
          bottom: thinBorder,
          left: thinBorder,
          right: thinBorder,
        };
      });

      // Apply hyperlink to web price cell if available
      if (webLinkCol > 0 && webLinkUrl) {
        const linkCell = dataRow.getCell(webLinkCol);
        linkCell.value = { text: typeof linkCell.value === "number" ? `$${(linkCell.value as number).toFixed(4)}` : "Web", hyperlink: webLinkUrl };
        linkCell.font = { color: { argb: "FF1565C0" }, underline: true, bold: true };
      }

      currentRow++;
    }

    if (maxSubRows > 1) {
      for (let c = 1; c <= STATIC_COLS; c++) {
        ws.mergeCells(partStartRow, c, partStartRow + maxSubRows - 1, c);
        ws.getCell(partStartRow, c).alignment = { vertical: "top" };
      }
    }
  }

  ws.views = [{ state: "frozen", xSplit: STATIC_COLS, ySplit: 2 }];

  if (totalCols > STATIC_COLS) {
    ws.autoFilter = {
      from: { row: 2, column: 1 },
      to: { row: 2, column: totalCols },
    };
  }

  return wb;
}

/** Trigger a browser download of the workbook */
export async function downloadWorkbook(
  wb: ExcelJS.Workbook,
  filename: string
): Promise<void> {
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
