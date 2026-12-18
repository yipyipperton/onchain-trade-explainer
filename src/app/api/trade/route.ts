import { NextResponse } from "next/server";
import { LookupError } from "@/lib/errors";
import { parseNetwork } from "@/lib/networks";
import { buildReport } from "@/lib/report";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawNetwork = url.searchParams.get("network");
  const choice = rawNetwork ? parseNetwork(rawNetwork) : "auto";
  if (!choice) {
    return NextResponse.json(
      { error: "Unknown network. Use mainnet, xdai (Gnosis), arbitrum_one, base, or auto." },
      { status: 400 },
    );
  }

  try {
    const report = await buildReport(choice, url.searchParams.get("q") ?? "");
    return NextResponse.json(report, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof LookupError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Unexpected error while building the explanation." }, { status: 500 });
  }
}
