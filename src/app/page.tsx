import { ExplainerApp } from "@/components/ExplainerApp";
import { aiAvailability } from "@/lib/ai";
import { LookupError } from "@/lib/errors";
import { parseNetwork, type NetworkChoice } from "@/lib/networks";
import { buildReport } from "@/lib/report";
import type { TradeReport } from "@/lib/types";

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? "";
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[]; network?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawQuery = first(params.q).trim();
  const rawNetwork = first(params.network).trim();
  const parsed = rawNetwork ? parseNetwork(rawNetwork) : "auto";
  const choice: NetworkChoice = parsed ?? "auto";

  let report: TradeReport | null = null;
  let error: string | null = null;
  if (rawNetwork && !parsed) {
    error = "Unknown network. Use mainnet, xdai (Gnosis), arbitrum_one, base, or auto.";
  } else if (rawQuery) {
    try {
      report = await buildReport(choice, rawQuery);
    } catch (caught) {
      error = caught instanceof LookupError ? caught.message : "Unexpected error while building the explanation.";
      if (!(caught instanceof LookupError)) console.error(caught);
    }
  }

  const ai = aiAvailability();

  return (
    <ExplainerApp
      initialQuery={report?.query || rawQuery}
      initialNetwork={report?.network ?? choice}
      initialReport={report}
      initialError={error}
      aiAvailable={ai.aiAvailable}
      aiProvider={ai.provider}
      aiModel={ai.model}
    />
  );
}
