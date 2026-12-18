import { parseNetwork, type NetworkId } from "../networks";
import { LIVE_TRADE_DEFAULT, LIVE_TRADE_MAX, LIVE_TRADE_MIN } from "./constants";

export interface ParsedLiveQuery {
  network: NetworkId;
  limit: number;
  refresh: boolean;
}

export function parseLiveTradesQuery(
  params: URLSearchParams,
): { ok: true; value: ParsedLiveQuery } | { ok: false; status: number; error: string } {
  const rawNetwork = params.get("network");
  const parsed = rawNetwork ? parseNetwork(rawNetwork) : "mainnet";
  if (!parsed) {
    return {
      ok: false,
      status: 400,
      error: "Unknown network. Use mainnet, xdai (Gnosis), arbitrum_one, base, or a friendly name such as ethereum, gnosis, or arbitrum.",
    };
  }

  const rawLimit = params.get("limit");
  let limit = LIVE_TRADE_DEFAULT;
  if (rawLimit !== null && rawLimit !== "") {
    if (!/^\d+$/.test(rawLimit)) {
      return { ok: false, status: 400, error: "limit must be an integer from 8 to 15." };
    }
    limit = Number(rawLimit);
    if (limit < LIVE_TRADE_MIN || limit > LIVE_TRADE_MAX) {
      return { ok: false, status: 400, error: "limit must be an integer from 8 to 15." };
    }
  }

  return {
    ok: true,
    value: {
      network: parsed === "auto" ? "mainnet" : parsed,
      limit,
      refresh: params.get("refresh") === "1",
    },
  };
}
