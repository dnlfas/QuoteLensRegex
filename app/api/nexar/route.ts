import { NextRequest, NextResponse } from "next/server";
import { fetchTrustedPartsPart } from "@/lib/trustedparts/client";

export async function POST(req: NextRequest) {
  const { mpn, qty } = await req.json();

  if (!mpn || typeof mpn !== "string") {
    return NextResponse.json({ error: "MPN required" }, { status: 400 });
  }

  const companyId = process.env.TRUSTEDPARTS_COMPANY_ID;
  const apiKey = process.env.TRUSTEDPARTS_API_KEY;

  // Skip silently if credentials are missing or still placeholder
  if (
    !companyId || !apiKey ||
    companyId === "your-company-id" ||
    apiKey === "your-api-key"
  ) {
    return NextResponse.json({ notFound: true });
  }

  try {
    const data = await fetchTrustedPartsPart(
      mpn,
      companyId,
      apiKey,
      typeof qty === "number" ? qty : 1
    );
    if (!data) {
      return NextResponse.json({ notFound: true });
    }
    return NextResponse.json(data);
  } catch (err) {
    const msg = String(err);
    // Treat auth failures as "not available" rather than hard errors
    if (msg.includes("401") || msg.includes("403") || msg.includes("Unauthorized")) {
      return NextResponse.json({ notFound: true });
    }
    console.error("[trustedparts]", err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
