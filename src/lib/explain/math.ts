export interface AmountDelta {
  /** Positive means the trader did better than the reference price. */
  amount: bigint;
  /** The reference outcome, in the same token as `amount`. */
  baseline: bigint;
  comparable: boolean;
}

export interface Surplus extends AmountDelta {
  /** Buy token for sell orders (extra tokens received). Sell token for buy orders (tokens saved). */
  tokenSide: "buy" | "sell";
}

interface FillInput {
  kind: "sell" | "buy";
  sellAmount: bigint;
  buyAmount: bigint;
  executedSellAmount: bigint;
  executedBuyAmount: bigint;
}

/**
 * Surplus versus the signed limit, on the portion that actually filled.
 * Sell orders: extra buy token above `buyAmount * filledSell / sellAmount`.
 * Buy orders: sell token saved versus `sellAmount * filledBuy / buyAmount`.
 * Division truncates toward zero, matching on-chain integer math.
 */
export function computeSurplus(input: FillInput): Surplus {
  const tokenSide = input.kind === "sell" ? "buy" : "sell";
  if (input.kind === "sell") {
    if (input.sellAmount === 0n || input.executedSellAmount === 0n) {
      return { amount: 0n, baseline: 0n, comparable: false, tokenSide };
    }
    const baseline = (input.buyAmount * input.executedSellAmount) / input.sellAmount;
    return {
      amount: input.executedBuyAmount - baseline,
      baseline,
      comparable: baseline !== 0n,
      tokenSide,
    };
  }
  if (input.buyAmount === 0n || input.executedBuyAmount === 0n) {
    return { amount: 0n, baseline: 0n, comparable: false, tokenSide };
  }
  const baseline = (input.sellAmount * input.executedBuyAmount) / input.buyAmount;
  return {
    amount: baseline - input.executedSellAmount,
    baseline,
    comparable: baseline !== 0n,
    tokenSide,
  };
}

/**
 * Execution versus the quote attached to the order, scaled to the filled size.
 * Positive means the trader got a better price than the quote.
 */
export function computeQuoteDelta(
  input: FillInput & { quoteSellAmount: bigint; quoteBuyAmount: bigint },
): AmountDelta | null {
  if (input.quoteSellAmount === 0n || input.quoteBuyAmount === 0n) return null;
  if (input.kind === "sell") {
    if (input.executedSellAmount === 0n) return null;
    const baseline = (input.quoteBuyAmount * input.executedSellAmount) / input.quoteSellAmount;
    if (baseline === 0n) return { amount: input.executedBuyAmount, baseline, comparable: false };
    return { amount: input.executedBuyAmount - baseline, baseline, comparable: true };
  }
  if (input.executedBuyAmount === 0n) return null;
  const baseline = (input.quoteSellAmount * input.executedBuyAmount) / input.quoteBuyAmount;
  if (baseline === 0n) return { amount: 0n, baseline, comparable: false };
  return { amount: baseline - input.executedSellAmount, baseline, comparable: true };
}

export function computeFillRatio(input: FillInput): { filled: bigint; total: bigint } | null {
  if (input.kind === "buy") {
    if (input.buyAmount === 0n) return null;
    return { filled: input.executedBuyAmount, total: input.buyAmount };
  }
  if (input.sellAmount === 0n) return null;
  return { filled: input.executedSellAmount, total: input.sellAmount };
}
