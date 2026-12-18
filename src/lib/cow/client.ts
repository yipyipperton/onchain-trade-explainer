import { COW_API_BASE, NETWORKS, NETWORK_IDS, type NetworkChoice, type NetworkId } from "../networks";
import { LookupError } from "../errors";
import { noteCowRateLimit, paceCowRequest, readCowCache, rememberOrders, writeCowCache } from "./gate";
import type { CompetitionSummary, CowOrder, CowTrade } from "./types";

const USER_AGENT = "onchain-trade-explainer";

async function cowGet(url: string, attempt = 0): Promise<{ status: number; json: unknown }> {
  if (attempt === 0) {
    const cached = readCowCache(url);
    if (cached) return cached;
  }
  await paceCowRequest();
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: "application/json", "user-agent": USER_AGENT },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "network error";
    throw new LookupError(`Could not reach the CoW Protocol API (${reason}).`, 502);
  }

  if (response.status === 429 && attempt < 1) {
    noteCowRateLimit(1_500);
    await response.arrayBuffer().catch(() => undefined);
    return cowGet(url, attempt + 1);
  }

  const text = await response.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text) as unknown;
    } catch {
      throw new LookupError(`The CoW Protocol API returned a non-JSON response (${response.status}).`, 502);
    }
  }
  if (response.status === 200) writeCowCache(url, 200, json);
  return { status: response.status, json };
}

function assertOk(status: number, what: string): void {
  if (status === 429) {
    throw new LookupError("The CoW Protocol API rate limit was hit. Wait a moment and try again.", 429);
  }
  if (status !== 200) {
    throw new LookupError(`The CoW Protocol API returned ${status} while loading ${what}.`, 502);
  }
}

function isOrder(value: unknown): value is CowOrder {
  if (!value || typeof value !== "object") return false;
  const order = value as Record<string, unknown>;
  return (
    typeof order.uid === "string" &&
    typeof order.owner === "string" &&
    typeof order.sellToken === "string" &&
    typeof order.buyToken === "string" &&
    typeof order.sellAmount === "string" &&
    typeof order.buyAmount === "string" &&
    (order.kind === "sell" || order.kind === "buy")
  );
}

export async function fetchOrder(network: NetworkId, uid: string): Promise<CowOrder | null> {
  const { status, json } = await cowGet(`${COW_API_BASE}/${network}/api/v1/orders/${uid}`);
  if (status === 404) return null;
  assertOk(status, "the order");
  if (!isOrder(json)) throw new LookupError("The CoW Protocol API returned an unexpected order payload.", 502);
  return json;
}

export async function fetchOrdersByTx(network: NetworkId, txHash: string): Promise<CowOrder[] | null> {
  const { status, json } = await cowGet(`${COW_API_BASE}/${network}/api/v1/transactions/${txHash}/orders`);
  if (status === 404) return null;
  assertOk(status, "the settlement");
  if (!Array.isArray(json) || !json.every(isOrder)) {
    throw new LookupError("The CoW Protocol API returned an unexpected settlement payload.", 502);
  }
  rememberOrders(network, json);
  return json;
}

export async function fetchTrades(network: NetworkId, uid: string): Promise<CowTrade[]> {
  const { status, json } = await cowGet(
    `${COW_API_BASE}/${network}/api/v1/trades?orderUid=${encodeURIComponent(uid)}`,
  );
  if (status === 404) return [];
  assertOk(status, "the trades");
  if (!Array.isArray(json)) return [];
  return json.filter((entry): entry is CowTrade => Boolean(entry) && typeof entry === "object");
}

export async function fetchCompetition(network: NetworkId, txHash: string): Promise<CompetitionSummary | null> {
  const { status, json } = await cowGet(
    `${COW_API_BASE}/${network}/api/v2/solver_competition/by_tx_hash/${txHash}`,
  );
  if (status === 404) return null;
  if (status === 429 || status !== 200 || !json || typeof json !== "object") return null;
  const record = json as Record<string, unknown>;
  const solutions = Array.isArray(record.solutions) ? record.solutions : [];
  const winner = solutions.find((solution) => {
    if (!solution || typeof solution !== "object") return false;
    const item = solution as Record<string, unknown>;
    return item.isWinner === true || item.ranking === 1;
  }) as Record<string, unknown> | undefined;
  const auction = record.auction && typeof record.auction === "object" ? (record.auction as Record<string, unknown>) : null;
  const auctionOrders = auction && Array.isArray(auction.orders) ? auction.orders.length : null;
  return {
    auctionId: typeof record.auctionId === "number" ? record.auctionId : null,
    transactionHashes: Array.isArray(record.transactionHashes)
      ? record.transactionHashes.filter((hash): hash is string => typeof hash === "string")
      : [],
    solverCount: solutions.length > 0 ? solutions.length : null,
    winningSolver: typeof winner?.solverAddress === "string" ? winner.solverAddress : null,
    auctionOrderCount: auctionOrders,
  };
}

function notFoundMessage(network: NetworkId, kind: "order" | "transaction"): string {
  const name = NETWORKS[network].name;
  return kind === "order"
    ? `No CoW Protocol order with that UID on ${name}.`
    : `That transaction is not a CoW Protocol settlement on ${name}.`;
}

async function loadOne(network: NetworkId, kind: "order" | "transaction", id: string): Promise<CowOrder[] | null> {
  if (kind === "order") {
    const order = await fetchOrder(network, id);
    return order ? [order] : null;
  }
  return fetchOrdersByTx(network, id);
}

export async function locateOrders(
  choice: NetworkChoice,
  kind: "order" | "transaction",
  id: string,
): Promise<{ network: NetworkId; orders: CowOrder[]; alsoFoundOn: NetworkId[] }> {
  if (choice !== "auto") {
    const orders = await loadOne(choice, kind, id);
    if (!orders || orders.length === 0) throw new LookupError(notFoundMessage(choice, kind), 404);
    return { network: choice, orders, alsoFoundOn: [] };
  }

  const settled = await Promise.all(
    NETWORK_IDS.map(async (network) => {
      try {
        const orders = await loadOne(network, kind, id);
        return { network, orders, error: null as Error | null };
      } catch (error) {
        return { network, orders: null, error: error instanceof Error ? error : new Error("failed") };
      }
    }),
  );

  const hits = settled.filter(
    (entry): entry is { network: NetworkId; orders: CowOrder[]; error: null } =>
      Array.isArray(entry.orders) && entry.orders.length > 0,
  );
  if (hits.length === 0) {
    const errors = settled.map((entry) => entry.error).filter((error): error is Error => Boolean(error));
    if (errors.length === settled.length && errors[0]) throw errors[0];
    throw new LookupError(
      "Nothing with that id was found on Ethereum, Gnosis Chain, Arbitrum One, or Base.",
      404,
    );
  }

  const [first, ...rest] = hits;
  return { network: first.network, orders: first.orders, alsoFoundOn: rest.map((hit) => hit.network) };
}
