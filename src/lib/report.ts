import { fetchCompetition, fetchOrdersByTx, fetchTrades, locateOrders } from "./cow/client";
import { normalizeOrder } from "./cow/normalize";
import type { CowOrder, CowTrade } from "./cow/types";
import { detectQuery } from "./detect";
import { explainBatch, explainOrder, type ExplainContext } from "./explain/engine";
import { LookupError } from "./errors";
import { NETWORKS, type NetworkChoice, type NetworkId } from "./networks";
import { resolveTokens } from "./tokens/resolve";
import type { ExplainedOrder, SettlementSummary, TradeReport } from "./types";

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      out[index] = await fn(items[index], index);
    }
  });
  await Promise.all(workers);
  return out;
}

function collectAddresses(orders: CowOrder[], trades: CowTrade[][]): string[] {
  const addresses = new Set<string>();
  orders.forEach((order) => {
    addresses.add(order.sellToken);
    addresses.add(order.buyToken);
    if (order.executedFeeToken) addresses.add(order.executedFeeToken);
  });
  for (const group of trades) {
    for (const trade of group) {
      for (const fee of trade.executedProtocolFees ?? []) {
        if (fee.token) addresses.add(fee.token);
      }
    }
  }
  return [...addresses];
}

function uniqueStrings(values: (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

export async function buildReport(choice: NetworkChoice, rawQuery: string): Promise<TradeReport> {
  const detection = detectQuery(rawQuery);
  if (detection.kind !== "order" && detection.kind !== "transaction") {
    throw new LookupError(detection.message ?? "Enter an order UID or a settlement transaction hash.", 400);
  }
  const id = detection.normalized ?? rawQuery;
  const located = await locateOrders(choice, detection.kind, id);
  const network: NetworkId = located.network;

  const traded = await mapPool(located.orders, 5, async (order) => {
    try {
      return await fetchTrades(network, order.uid);
    } catch {
      return [] as CowTrade[];
    }
  });

  const tokens = await resolveTokens(network, collectAddresses(located.orders, traded));
  const normalized = located.orders.map((order, index) => normalizeOrder(order, traded[index] ?? [], tokens));

  const txHashes = uniqueStrings(normalized.flatMap((order) => order.fills.map((fill) => fill.txHash)));
  const blockNumbers = [
    ...new Set(
      normalized.flatMap((order) => order.fills.map((fill) => fill.blockNumber).filter((block): block is number => block !== null)),
    ),
  ];
  const primaryTx = detection.kind === "transaction" ? id : (txHashes[0] ?? null);

  let orderCount = normalized.length;
  if (detection.kind === "order" && primaryTx) {
    try {
      const siblings = await fetchOrdersByTx(network, primaryTx);
      if (siblings && siblings.length > 0) orderCount = siblings.length;
    } catch {
      orderCount = normalized.length;
    }
  }

  const competition = primaryTx ? await fetchCompetition(network, primaryTx).catch(() => null) : null;
  const context: ExplainContext = {
    network,
    coSettledOrderCount: primaryTx ? orderCount : null,
    auctionId: competition?.auctionId ?? null,
    solverCount: competition?.solverCount ?? null,
    winningSolver: competition?.winningSolver ?? null,
    auctionOrderCount: competition?.auctionOrderCount ?? null,
  };

  const orders: ExplainedOrder[] = normalized.map((order, index) => ({
    uid: order.uid,
    owner: order.owner,
    status: order.status,
    kind: order.kind,
    sellSymbol: order.sellToken.symbol,
    buySymbol: order.buyToken.symbol,
    explanation: explainOrder(order, context),
    raw: {
      order: located.orders[index],
      trades: traded[index] ?? [],
    },
  }));

  const settlement: SettlementSummary = {
    txHashes: detection.kind === "transaction" ? uniqueStrings([id, ...txHashes]) : txHashes,
    blockNumbers,
    orderCount,
    auctionId: context.auctionId,
    solverCount: context.solverCount,
    winningSolver: context.winningSolver,
    auctionOrderCount: context.auctionOrderCount,
  };

  return {
    network,
    networkName: NETWORKS[network].name,
    chainId: NETWORKS[network].chainId,
    query: id,
    queryKind: detection.kind,
    alsoFoundOn: located.alsoFoundOn,
    settlement,
    overview: explainBatch(normalized, context, primaryTx),
    orders,
    fetchedAt: new Date().toISOString(),
  };
}
