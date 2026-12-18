import { NextResponse } from "next/server";
import { LookupError } from "@/lib/errors";
import { getLiveTrades } from "@/lib/live/load";
import { parseLiveTradesQuery } from "@/lib/live/query";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const parsed = parseLiveTradesQuery(new URL(request.url).searchParams);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: parsed.status });
  }

  try {
    const body = await getLiveTrades(parsed.value.network, parsed.value.limit, {
      bypass: parsed.value.refresh,
    });
    return NextResponse.json(body, {
      headers: {
        "cache-control": "public, max-age=15, s-maxage=20, stale-while-revalidate=30",
      },
    });
  } catch (error) {
    if (error instanceof LookupError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Unexpected error while reading live settlements." }, { status: 500 });
  }
}
