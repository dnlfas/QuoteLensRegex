// QuoteLensRegex — DigiKey market pricing not available (no API key required).
// Returns notFound so the UI gracefully shows no market price.
import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json({ notFound: true });
}
