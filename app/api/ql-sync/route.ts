import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

const SYNC_PATH = path.join(process.cwd(), "data", "ql-sync.json");

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    fs.mkdirSync(path.dirname(SYNC_PATH), { recursive: true });
    fs.writeFileSync(SYNC_PATH, JSON.stringify({
      quotes: body.quotes ?? [],
      marketPrices: body.marketPrices ?? [],
    }), "utf-8");
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
