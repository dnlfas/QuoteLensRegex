import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const SYNC_PATH = path.join(process.cwd(), "data", "ql-sync.json");

export async function GET() {
  try {
    if (!fs.existsSync(SYNC_PATH)) {
      return NextResponse.json({ synced: false, quotes: [] });
    }
    const raw = fs.readFileSync(SYNC_PATH, "utf-8");
    const data = JSON.parse(raw);
    // Support old format (bare array) and new format ({ quotes, marketPrices })
    const quotes = Array.isArray(data) ? data : (data.quotes ?? []);
    const marketPrices = Array.isArray(data) ? [] : (data.marketPrices ?? []);
    return NextResponse.json({ synced: true, quotes, marketPrices });
  } catch {
    return NextResponse.json({ synced: false, quotes: [] });
  }
}
