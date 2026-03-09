import { NextRequest, NextResponse } from "next/server";
import { fetchMouserPart } from "@/lib/mouser/client";

export async function POST(req: NextRequest) {
  const { mpn, qty } = await req.json();

  if (!mpn || typeof mpn !== "string") {
    return NextResponse.json({ error: "MPN required" }, { status: 400 });
  }

  const apiKey = process.env.MOUSER_API_KEY;

  if (!apiKey) {
    return NextResponse.json({ notFound: true });
  }

  try {
    const data = await fetchMouserPart(
      mpn,
      apiKey,
      typeof qty === "number" ? qty : 1
    );
    if (!data) {
      return NextResponse.json({ notFound: true });
    }
    return NextResponse.json(data);
  } catch (err) {
    console.error("[mouser]", err);
    return NextResponse.json({ error: String(err) }, { status: 500 });
  }
}
