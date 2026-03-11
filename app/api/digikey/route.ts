import { NextRequest, NextResponse } from "next/server";
import { fetchDigiKeyPart } from "@/lib/digikey/client";

export async function POST(req: NextRequest) {
  const { mpn, qty, mfg } = await req.json();

  if (!mpn || typeof mpn !== "string") {
    return NextResponse.json({ error: "MPN required" }, { status: 400 });
  }

  const clientId = process.env.DIGIKEY_CLIENT_ID;
  const clientSecret = process.env.DIGIKEY_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { error: "Digi-Key credentials not configured" },
      { status: 503 }
    );
  }

  try {
    const data = await fetchDigiKeyPart(
      mpn,
      clientId,
      clientSecret,
      typeof qty === "number" ? qty : 1,
      typeof mfg === "string" ? mfg : undefined
    );
    if (!data) {
      return NextResponse.json({ notFound: true });
    }
    return NextResponse.json(data);
  } catch (err) {
    console.error("[digikey]", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
