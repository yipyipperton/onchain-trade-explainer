import { describeFeePolicy, parseAppData, type AppMeta } from "./appdata";
import type { CowOrder, CowTrade } from "./types";
import { toBigInt } from "../format";
import type { TokenInfo } from "../tokens/types";

export interface ProtocolFeeLine {
  token: TokenInfo;
  amount: bigint;
  label: string;
}

export interface OrderFill {
  txHash: string | null;
  blockNumber: number | null;
}

export interface NormalizedOrder {
  uid: string;
  owner: string;
  receiver: string | null;
  onchainUser: string | null;
  status: string;
  kind: "sell" | "buy";
  protocolClass: string;
  partiallyFillable: boolean;
  sellToken: TokenInfo;
  buyToken: TokenInfo;
  sellAmount: bigint;
  buyAmount: bigint;
  executedSellAmount: bigint;
  executedBuyAmount: bigint;
  feeAmount: bigint;
  executedFee: bigint;
  executedFeeToken: TokenInfo | null;
  signingScheme: string;
  validTo: number;
  creationDate: string | null;
  invalidated: boolean;
  isLiquidityOrder: boolean;
  isEthFlow: boolean;
  ethFlowRefunded: boolean | null;
  app: AppMeta;
  quote: { sellAmount: bigint; buyAmount: bigint; feeAmount: bigint } | null;
  protocolFees: ProtocolFeeLine[];
  fills: OrderFill[];
}

function unknownToken(address: string): TokenInfo {
  return {
    address: address.toLowerCase(),
    symbol: `${address.slice(0, 6)}…${address.slice(-4)}`,
    decimals: 18,
    name: "Unknown token",
    source: "unknown",
    uncertain: true,
  };
}

function tokenFrom(map: Map<string, TokenInfo>, address: string): TokenInfo {
  return map.get(address.toLowerCase()) ?? unknownToken(address);
}

export function normalizeOrder(
  order: CowOrder,
  trades: CowTrade[],
  tokens: Map<string, TokenInfo>,
): NormalizedOrder {
  const quote = order.quote;
  const quoteSell = toBigInt(quote?.sellAmount);
  const quoteBuy = toBigInt(quote?.buyAmount);
  const hasQuote = quoteSell > 0n && quoteBuy > 0n;

  const feeTotals = new Map<string, ProtocolFeeLine>();
  for (const trade of trades) {
    for (const fee of trade.executedProtocolFees ?? []) {
      if (!fee.token) continue;
      const amount = toBigInt(fee.amount);
      const label = describeFeePolicy(fee.policy);
      const key = `${fee.token.toLowerCase()}|${label}`;
      const existing = feeTotals.get(key);
      if (existing) {
        existing.amount += amount;
      } else {
        feeTotals.set(key, { token: tokenFrom(tokens, fee.token), amount, label });
      }
    }
  }

  const feeToken = order.executedFeeToken ? tokenFrom(tokens, order.executedFeeToken) : null;

  return {
    uid: order.uid,
    owner: order.owner,
    receiver: order.receiver ?? null,
    onchainUser: order.onchainUser ?? null,
    status: order.status ?? "unknown",
    kind: order.kind,
    protocolClass: order.class ?? "limit",
    partiallyFillable: Boolean(order.partiallyFillable),
    sellToken: tokenFrom(tokens, order.sellToken),
    buyToken: tokenFrom(tokens, order.buyToken),
    sellAmount: toBigInt(order.sellAmount),
    buyAmount: toBigInt(order.buyAmount),
    executedSellAmount: toBigInt(order.executedSellAmount),
    executedBuyAmount: toBigInt(order.executedBuyAmount),
    feeAmount: toBigInt(order.feeAmount),
    executedFee: toBigInt(order.executedFee),
    executedFeeToken: feeToken,
    signingScheme: order.signingScheme ?? "unknown",
    validTo: order.validTo ?? 0,
    creationDate: order.creationDate ?? null,
    invalidated: Boolean(order.invalidated),
    isLiquidityOrder: Boolean(order.isLiquidityOrder),
    isEthFlow: Boolean(order.ethflowData),
    ethFlowRefunded: order.ethflowData ? Boolean(order.ethflowData.isRefunded) : null,
    app: parseAppData(order.fullAppData),
    quote: hasQuote ? { sellAmount: quoteSell, buyAmount: quoteBuy, feeAmount: toBigInt(quote?.feeAmount) } : null,
    protocolFees: [...feeTotals.values()],
    fills: trades.map((trade) => ({
      txHash: trade.txHash ?? null,
      blockNumber: typeof trade.blockNumber === "number" ? trade.blockNumber : null,
    })),
  };
}
