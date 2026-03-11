// QuoteLensRegex — Mouser market pricing not available (no API key required).
import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ notFound: true });
}
