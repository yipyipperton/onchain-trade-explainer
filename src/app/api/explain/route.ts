import { NextResponse } from "next/server";
import { aiAvailability, narrateReport } from "@/lib/ai";
import { LookupError } from "@/lib/errors";
import { isNetworkChoice, parseNetwork, type NetworkChoice } from "@/lib/networks";
import { buildReport } from "@/lib/report";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(aiAvailability(), { headers: { "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Expected a JSON body with network and q." }, { status: 400 });
  }
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const rawNetwork = typeof record.network === "string" ? record.network : "auto";
  const choice = parseNetwork(rawNetwork);
  if (!choice || !isNetworkChoice(choice)) {
    return NextResponse.json(
      { error: "Unknown network. Use mainnet, xdai (Gnosis), arbitrum_one, base, or auto." },
      { status: 400 },
    );
  }
  const query = typeof record.q === "string" ? record.q : "";
  const network: NetworkChoice = choice;

  try {
    const report = await buildReport(network, query);
    const narrative = await narrateReport(report);
    return NextResponse.json({ ...narrative, report }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof LookupError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error(error);
    return NextResponse.json({ error: "Unexpected error while writing the explanation." }, { status: 500 });
  }
}
