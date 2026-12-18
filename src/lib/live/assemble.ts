import type { CowOrder } from "../cow/types";
import { computeSurplus } from "../explain/math";
import { formatSignedPercent, formatUnits, toBigInt } from "../format";
import { NETWORKS, type NetworkId } from "../networks";
import type { TokenInfo } from "../tokens/types";
import { SETTLEMENT_CONTRACT } from "./constants";
import type { DecodedTrade } from "./decode";
import type { LiveTrade, LiveTradesResponse } from "./types";

function fallbackToken(address: string): TokenInfo {
  return {
    address: address.toLowerCase(),
    symbol: `${address.slice(0, 6)}…${address.slice(-4)}`,
    decimals: 18,
    name: "Unknown token",
    source: "unknown",
    uncertain: true,
  };
}

function tokenFor(tokens: Map<string, TokenInfo>, address: string): TokenInfo {
  return tokens.get(address.toLowerCase()) ?? fallbackToken(address);
}

function formatSurplus(amount: bigint, token: TokenInfo): string {
  const negative = amount < 0n;
  const text = formatUnits(negative ? -amount : amount, token.decimals);
  if (amount > 0n) return `+${text} ${token.symbol}`;
  if (amount < 0n) return `-${text} ${token.symbol}`;
  return `${text} ${token.symbol}`;
}

export function batchSizes(trades: DecodedTrade[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const trade of trades) {
    counts.set(trade.txHash, (counts.get(trade.txHash) ?? 0) + 1);
  }
  return counts;
}

export function pickRecentTrades(trades: DecodedTrade[], limit: number): DecodedTrade[] {
  return [...trades]
    .sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex || (a.orderUid < b.orderUid ? 1 : -1))
    .slice(0, limit);
}

function findOrder(orders: CowOrder[] | null | undefined, uid: string): CowOrder | null {
  if (!orders) return null;
  const target = uid.toLowerCase();
  return orders.find((order) => order.uid.toLowerCase() === target) ?? null;
}

export function assembleLiveTrades(input: {
  network: NetworkId;
  trades: DecodedTrade[];
  limit: number;
  timestamps: Map<number, number>;
  ordersByTx: Map<string, CowOrder[] | null>;
  tokens: Map<string, TokenInfo>;
  fetchedAt: Date;
  cached?: boolean;
  stale?: boolean;
}): LiveTradesResponse {
  const counts = batchSizes(input.trades);
  const selected = pickRecentTrades(input.trades, input.limit);
  let missingSurplus = 0;

  const trades: LiveTrade[] = selected.map((trade) => {
    const sell = tokenFor(input.tokens, trade.sellToken);
    const buy = tokenFor(input.tokens, trade.buyToken);
    const order = findOrder(input.ordersByTx.get(trade.txHash), trade.orderUid);
    const unix = input.timestamps.get(trade.blockNumber);
    let surplus: string | null = null;
    let surplusPercent: string | null = null;
    if (order && (order.kind === "sell" || order.kind === "buy")) {
      const result = computeSurplus({
        kind: order.kind,
        sellAmount: toBigInt(order.sellAmount),
        buyAmount: toBigInt(order.buyAmount),
        executedSellAmount: trade.sellAmount,
        executedBuyAmount: trade.buyAmount,
      });
      if (result.comparable || result.amount !== 0n) {
        const token = result.tokenSide === "sell" ? sell : buy;
        surplus = formatSurplus(result.amount, token);
        const percent = result.comparable ? formatSignedPercent(result.amount, result.baseline) : null;
        surplusPercent = percent === "0.00%" || percent === "+0.00%" || percent === "-0.00%" ? null : percent;
      }
    } else {
      missingSurplus += 1;
    }

    return {
      orderUid: trade.orderUid,
      owner: trade.owner,
      txHash: trade.txHash,
      blockNumber: trade.blockNumber,
      logIndex: trade.logIndex,
      timestamp: unix ? new Date(unix * 1000).toISOString() : null,
      sellSymbol: sell.symbol,
      buySymbol: buy.symbol,
      sellAmount: formatUnits(trade.sellAmount, sell.decimals),
      buyAmount: formatUnits(trade.buyAmount, buy.decimals),
      sellAmountRaw: trade.sellAmount.toString(),
      buyAmountRaw: trade.buyAmount.toString(),
      surplus,
      surplusPercent,
      batchSize: counts.get(trade.txHash) ?? 1,
    };
  });

  const network = NETWORKS[input.network];
  let notice: string | null = null;
  if (trades.length === 0) {
    notice = `No CoW Protocol settlements showed up in the recent block window on ${network.name}.`;
  } else if (missingSurplus > 0) {
    notice = "Surplus is omitted on rows the order book has not indexed yet. Amounts still come from the settlement log.";
  }

  return {
    network: input.network,
    networkName: network.name,
    chainId: network.chainId,
    settlementContract: SETTLEMENT_CONTRACT,
    fetchedAt: input.fetchedAt.toISOString(),
    cached: input.cached ?? false,
    stale: input.stale ?? false,
    trades,
    notice,
  };
}
