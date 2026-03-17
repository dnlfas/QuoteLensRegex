import { NextRequest, NextResponse } from "next/server";
import path from "path";
import ExcelJS from "exceljs";

export async function GET(req: NextRequest) {
  const mpn = req.nextUrl.searchParams.get("mpn") ?? "6ES7212-1HE40-0XB0";
  try {
    const filePath = path.join(process.cwd(), "data", "plc-city-stock.xlsx");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(filePath);
    const ws = wb.worksheets[0];

    let headerRow = -1;
    const rowSamples: unknown[] = [];
    ws.eachRow((row, rowNum) => {
      if (rowNum <= 5) rowSamples.push({ rowNum, values: row.values });
      const vals = (row.values as (string | null)[]).map((v) =>
        typeof v === "string" ? v.trim().toUpperCase() : ""
      );
      if (vals.includes("MPN") && headerRow === -1) headerRow = rowNum;
    });

    const headers = (ws.getRow(headerRow).values as (string | null)[]).map((v) =>
      typeof v === "string" ? v.trim().toLowerCase() : ""
    );

    const iMpn = headers.findIndex((h) => h === "mpn");
    const normalize = (s: string) => s.trim().toUpperCase().replace(/[\s\-]/g, "");
    const key = normalize(mpn);

    let match: unknown = null;
    ws.eachRow((row, rowNum) => {
      if (rowNum <= headerRow) return;
      const v = row.values as (string | number | null)[];
      const rowMpn = String(v[iMpn] ?? "").trim();
      if (normalize(rowMpn) === key) match = { rowNum, values: v };
    });

    return NextResponse.json({
      filePath,
      totalRows: ws.rowCount,
      headerRow,
      headers,
      iMpn,
      searchKey: key,
      match,
      first5Rows: rowSamples,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
