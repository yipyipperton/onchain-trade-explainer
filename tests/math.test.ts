import { describe, expect, it } from "vitest";
import { computeFillRatio, computeQuoteDelta, computeSurplus } from "@/lib/explain/math";

describe("computeSurplus", () => {
  it("measures extra buy token on a fulfilled sell order", () => {
    const surplus = computeSurplus({
      kind: "sell",
      sellAmount: 250000000000000000n,
      buyAmount: 365712512n,
      executedSellAmount: 250000000000000000n,
      executedBuyAmount: 372821205n,
    });
    expect(surplus.tokenSide).toBe("buy");
    expect(surplus.baseline).toBe(365712512n);
    expect(surplus.amount).toBe(7108693n);
    expect(surplus.comparable).toBe(true);
  });

  it("measures sell token saved on an exact buy order", () => {
    const surplus = computeSurplus({
      kind: "buy",
      sellAmount: 1522438371n,
      buyAmount: 1000000000000000000n,
      executedSellAmount: 1509502722n,
      executedBuyAmount: 1000000000000000000n,
    });
    expect(surplus.tokenSide).toBe("sell");
    expect(surplus.amount).toBe(12935649n);
    expect(surplus.baseline).toBe(1522438371n);
  });

  it("scales the limit to a partial fill", () => {
    const surplus = computeSurplus({
      kind: "sell",
      sellAmount: 1000n,
      buyAmount: 2000n,
      executedSellAmount: 400n,
      executedBuyAmount: 900n,
    });
    expect(surplus.baseline).toBe(800n);
    expect(surplus.amount).toBe(100n);
    expect(computeFillRatio({
      kind: "sell",
      sellAmount: 1000n,
      buyAmount: 2000n,
      executedSellAmount: 400n,
      executedBuyAmount: 900n,
    })).toEqual({ filled: 400n, total: 1000n });
  });

  it("reports a negative surplus when execution misses the limit", () => {
    const surplus = computeSurplus({
      kind: "sell",
      sellAmount: 100n,
      buyAmount: 200n,
      executedSellAmount: 100n,
      executedBuyAmount: 150n,
    });
    expect(surplus.amount).toBe(-50n);
  });

  it("is not comparable before any fill", () => {
    const surplus = computeSurplus({
      kind: "buy",
      sellAmount: 10n,
      buyAmount: 10n,
      executedSellAmount: 0n,
      executedBuyAmount: 0n,
    });
    expect(surplus.comparable).toBe(false);
    expect(surplus.amount).toBe(0n);
  });
});

describe("computeQuoteDelta", () => {
  it("flags a sell that cleared under the quote but can still beat the limit", () => {
    const delta = computeQuoteDelta({
      kind: "sell",
      sellAmount: 250000000000000000n,
      buyAmount: 365712512n,
      executedSellAmount: 250000000000000000n,
      executedBuyAmount: 372821205n,
      quoteSellAmount: 250000000000000000n,
      quoteBuyAmount: 375957407n,
    });
    expect(delta?.amount).toBe(-3136202n);
    expect(delta?.baseline).toBe(375957407n);
  });
});
