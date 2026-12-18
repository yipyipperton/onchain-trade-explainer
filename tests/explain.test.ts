import { describe, expect, it } from "vitest";
import { normalizeOrder } from "@/lib/cow/normalize";
import type { CowOrder, CowTrade } from "@/lib/cow/types";
import { explainOrder, type ExplainContext } from "@/lib/explain/engine";
import type { NormalizedOrder } from "@/lib/cow/normalize";
import type { TokenInfo } from "@/lib/tokens/types";

const WETH: TokenInfo = {
  address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
  symbol: "WETH",
  decimals: 18,
  name: "Wrapped Ether",
  source: "known",
  uncertain: false,
};
const USDT: TokenInfo = {
  address: "0xdac17f958d2ee523a2206206994597c13d831ec7",
  symbol: "USDT",
  decimals: 6,
  name: "Tether USD",
  source: "known",
  uncertain: false,
};
const USDC: TokenInfo = {
  address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  symbol: "USDC",
  decimals: 6,
  name: "USD Coin",
  source: "known",
  uncertain: false,
};

const CONTEXT: ExplainContext = {
  network: "mainnet",
  coSettledOrderCount: 1,
  auctionId: 14491115,
  solverCount: 29,
  winningSolver: "0xa7842153fde380a864726d0e91f14f6ffab7d46c",
  auctionOrderCount: 12,
};

function sellOrder(overrides: Partial<NormalizedOrder> = {}): NormalizedOrder {
  return {
    uid: `0x${"11".repeat(56)}`,
    owner: "0xba3cb449bd2b4adddbc894d8697f5170800eadec",
    receiver: "0x514a64e6cf33990ec5ad034c26c8c6c9e4ea45e0",
    onchainUser: "0x514a64e6cf33990ec5ad034c26c8c6c9e4ea45e0",
    status: "fulfilled",
    kind: "sell",
    protocolClass: "limit",
    partiallyFillable: false,
    sellToken: WETH,
    buyToken: USDT,
    sellAmount: 250000000000000000n,
    buyAmount: 365712512n,
    executedSellAmount: 250000000000000000n,
    executedBuyAmount: 372821205n,
    feeAmount: 0n,
    executedFee: 1799649111532960n,
    executedFeeToken: WETH,
    signingScheme: "eip712",
    validTo: 4294967295,
    creationDate: "2026-12-18T18:37:47.000Z",
    invalidated: false,
    isLiquidityOrder: false,
    isEthFlow: true,
    ethFlowRefunded: false,
    app: {
      appCode: "Trust wallet",
      orderClass: "market",
      slippageBips: 200,
      partnerFeeBps: 70,
      partnerFeeRecipient: "0xea5b5991f761ced44ffa99beacb72d691ee334ec",
      hooks: [],
    },
    quote: {
      sellAmount: 250000000000000000n,
      buyAmount: 375957407n,
      feeAmount: 44304121021146n,
    },
    protocolFees: [
      { token: USDT, amount: 75104n, label: "Volume fee (0.02%)" },
      { token: USDT, amount: 2628145n, label: "Volume fee (0.7%)" },
      { token: USDT, amount: 0n, label: "Price-improvement fee (99% of surplus over the quote)" },
    ],
    fills: [
      {
        txHash: "0x2183cc70e4eaec79cffc523ae0e062b0ec6d3d5146670fc013130685f7ff7984",
        blockNumber: 26659077,
      },
    ],
    ...overrides,
  };
}

describe("explainOrder", () => {
  it("explains the pinned WETH to USDT sell with surplus, quote gap, fees, and the batch", () => {
    const explanation = explainOrder(sellOrder(), CONTEXT);
    expect(explanation.quality).toBe("improved");
    expect(explanation.headline).toBe("Sold 0.25 WETH for 372.821205 USDT");
    expect(explanation.lede).toMatch(/batch auction/);
    expect(explanation.lede).toContain("7.108693 USDT");
    expect(explanation.lede).toContain("+1.94%");
    expect(explanation.badges.map((badge) => badge.label)).toEqual(
      expect.arrayContaining(["Fulfilled", "Sell order", "Fill-or-kill", "ETH-flow", "+1.94% vs limit"]),
    );
    expect(explanation.takeaways.join(" ")).toMatch(/only user order/);
    expect(explanation.takeaways.join(" ")).toMatch(/EthFlow/);

    const execution = explanation.stats.find((stat) => stat.label === "Execution price");
    const limit = explanation.stats.find((stat) => stat.label === "Limit price");
    const surplus = explanation.stats.find((stat) => stat.label === "Surplus vs limit");
    const fee = explanation.stats.find((stat) => stat.label === "Execution fee");
    expect(execution?.value).toBe("1,491.28482 USDT per WETH");
    expect(limit?.value).toBe("1,462.850048 USDT per WETH");
    expect(surplus?.value).toContain("+7.108693 USDT");
    expect(surplus?.value).toContain("+1.94%");
    expect(fee?.value).toBe("0.00179965 WETH");

    const price = explanation.sections.find((section) => section.id === "price")?.paragraphs.join(" ");
    expect(price).toMatch(/0\.83%/);
    expect(price).toMatch(/higher execution price is better/);

    const fees = explanation.sections.find((section) => section.id === "fees");
    expect(fees?.rows?.map((row) => row.value)).toEqual(expect.arrayContaining(["0.075104 USDT", "2.628145 USDT"]));
    expect(fees?.paragraphs.join(" ")).toMatch(/0\.7%/);
    expect(fees?.paragraphs.join(" ")).toMatch(/charged at zero/);

    const mev = explanation.sections.find((section) => section.id === "mev");
    expect(mev?.paragraphs.join(" ")).toMatch(/public mempool/);
    expect(mev?.paragraphs.join(" ")).toMatch(/29 solver proposals/);
    expect(mev?.rows?.find((row) => row.label === "Block")?.value).toBe("26,659,077");

    const trade = explanation.sections.find((section) => section.id === "trade")?.paragraphs.join(" ");
    expect(trade).toMatch(/market order with 2% slippage/);
    expect(trade).toMatch(/Trust wallet/);
    expect(trade).toMatch(/different address/);
    expect(explanation.links.map((link) => link.label)).toEqual(
      expect.arrayContaining(["CoW Explorer", "Block explorer", "WETH", "USDT"]),
    );
  });

  it("explains an exact buy as tokens saved, with hooks", () => {
    const explanation = explainOrder(
      sellOrder({
        kind: "buy",
        sellToken: USDC,
        buyToken: WETH,
        sellAmount: 1522438371n,
        buyAmount: 1000000000000000000n,
        executedSellAmount: 1509502722n,
        executedBuyAmount: 1000000000000000000n,
        executedFee: 4457454n,
        executedFeeToken: USDC,
        signingScheme: "eip1271",
        isEthFlow: false,
        ethFlowRefunded: null,
        partiallyFillable: false,
        app: {
          appCode: "aave-v3-interface-debt-swap",
          orderClass: "market",
          slippageBips: 84,
          partnerFeeBps: 25,
          partnerFeeRecipient: "0x464c71f6c2f760dda6093dcb91c24c39e5d6e18c",
          hooks: [
            { target: "0xd2cc30cb0e77b80a34b879ccb6da67799e4ecd83", dappId: "cow-sdk://flashloans/aave/v3/debt-swap", side: "pre" },
          ],
        },
        quote: { sellAmount: 1505381354n, buyAmount: 1000000000000000000n, feeAmount: 103504n },
        protocolFees: [],
      }),
      { ...CONTEXT, coSettledOrderCount: 2 },
    );

    expect(explanation.headline).toBe("Bought 1 WETH for 1,509.502722 USDC");
    expect(explanation.quality).toBe("improved");
    expect(explanation.lede).toContain("12.935649 USDC");
    expect(explanation.lede).toContain("+0.85%");
    expect(explanation.lede).toMatch(/less than the limit/);
    const price = explanation.sections.find((section) => section.id === "price")?.paragraphs.join(" ");
    expect(price).toMatch(/lower execution price is better/);
    const trade = explanation.sections.find((section) => section.id === "trade")?.paragraphs.join(" ");
    expect(trade).toMatch(/debt-swap/);
    expect(explanation.takeaways.join(" ")).toMatch(/1 other user order/);
    expect(explanation.stats.find((stat) => stat.label === "Execution price")?.value).toBe("1,509.502722 USDC per WETH");
  });

  it("explains an open order without inventing an execution price", () => {
    const explanation = explainOrder(
      sellOrder({
        status: "open",
        executedSellAmount: 0n,
        executedBuyAmount: 0n,
        executedFee: 0n,
        isEthFlow: false,
        quote: null,
        protocolFees: [],
        fills: [],
      }),
      { ...CONTEXT, coSettledOrderCount: null, auctionId: null, solverCount: null, winningSolver: null },
    );
    expect(explanation.quality).toBe("unfilled");
    expect(explanation.headline).toBe("Open order to sell 0.25 WETH");
    expect(explanation.stats.find((stat) => stat.label === "Execution price")?.value).toBe("—");
    expect(explanation.stats.find((stat) => stat.label === "Surplus vs limit")?.value).toBe("—");
    expect(explanation.lede).toMatch(/no execution price/);
  });

  it("calls out a partial fill", () => {
    const token = (symbol: string): TokenInfo => ({
      address: `0x${"22".repeat(20)}`,
      symbol,
      decimals: 18,
      name: symbol,
      source: "known",
      uncertain: false,
    });
    const explanation = explainOrder(
      sellOrder({
        partiallyFillable: true,
        sellToken: token("AAA"),
        buyToken: token("BBB"),
        sellAmount: 2000000000000000000n,
        buyAmount: 4000000000000000000n,
        executedSellAmount: 1000000000000000000n,
        executedBuyAmount: 3000000000000000000n,
        executedFee: 0n,
        executedFeeToken: null,
        isEthFlow: false,
        quote: null,
        protocolFees: [],
        app: {
          appCode: null,
          orderClass: null,
          slippageBips: null,
          partnerFeeBps: null,
          partnerFeeRecipient: null,
          hooks: [],
        },
      }),
      CONTEXT,
    );
    expect(explanation.lede).toContain("50.00% filled");
    expect(explanation.lede).toContain("1 BBB");
    expect(explanation.badges.map((badge) => badge.label)).toContain("Partially fillable");
    expect(explanation.quality).toBe("improved");
  });
});

describe("normalizeOrder", () => {
  it("sums protocol fees across fills and parses the order", () => {
    const raw: CowOrder = {
      uid: `0x${"11".repeat(56)}`,
      owner: WETH.address,
      sellToken: WETH.address,
      buyToken: USDT.address,
      sellAmount: "100",
      buyAmount: "200",
      executedSellAmount: "100",
      executedBuyAmount: "210",
      kind: "sell",
      status: "fulfilled",
      partiallyFillable: false,
      signingScheme: "eip712",
      fullAppData: JSON.stringify({ appCode: "CoW Swap", metadata: { orderClass: { orderClass: "limit" } } }),
    };
    const trades: CowTrade[] = [
      {
        txHash: `0x${"ab".repeat(32)}`,
        blockNumber: 10,
        executedProtocolFees: [{ policy: { volume: { factor: 0.0002 } }, amount: "4", token: USDT.address }],
      },
      {
        txHash: `0x${"cd".repeat(32)}`,
        blockNumber: 11,
        executedProtocolFees: [{ policy: { volume: { factor: 0.0002 } }, amount: "6", token: USDT.address }],
      },
    ];
    const tokens = new Map<string, TokenInfo>([
      [WETH.address, WETH],
      [USDT.address, USDT],
    ]);
    const normalized = normalizeOrder(raw, trades, tokens);
    expect(normalized.protocolFees).toEqual([{ token: USDT, amount: 10n, label: "Volume fee (0.02%)" }]);
    expect(normalized.app.appCode).toBe("CoW Swap");
    expect(normalized.fills).toHaveLength(2);
    const explanation = explainOrder(normalized, { ...CONTEXT, coSettledOrderCount: null });
    expect(explanation.sections.find((section) => section.id === "mev")?.paragraphs.join(" ")).toMatch(/2 trades/);
  });
});
