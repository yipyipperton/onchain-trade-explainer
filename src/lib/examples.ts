import type { NetworkId } from "./networks";

export interface ExampleTrade {
  id: string;
  network: NetworkId;
  query: string;
  kind: "order" | "transaction";
  title: string;
  detail: string;
}

/**
 * Real Ethereum mainnet settlements observed on the public CoW order book
 * on 18 Dec 2026. The ids are historical, so the one-click lookups keep working.
 */
export const EXAMPLES: ExampleTrade[] = [
  {
    id: "weth-usdt-sell",
    network: "mainnet",
    kind: "order",
    title: "Sell 0.25 WETH → USDT",
    detail: "Fill-or-kill · ETH-flow · surplus vs limit",
    query:
      "0x6b26e61d07c3b2fdb60320d9b21af47e8234f343f84cf25248f65356791f97baba3cb449bd2b4adddbc894d8697f5170800eadecffffffff",
  },
  {
    id: "usdc-weth-buy",
    network: "mainnet",
    kind: "order",
    title: "Buy 1 WETH with USDC",
    detail: "Exact-buy order · Aave debt-swap hook",
    query:
      "0x356eddf62b386ec4eb43cde3db5249c1d410ee9fe68a93746237daccd7dccdc5ba67f1c45cc84f1b451d30a660d43e88ea4607aa6b25862e",
  },
  {
    id: "usdt-usdc",
    network: "mainnet",
    kind: "order",
    title: "Sell 43,000 USDT → USDC",
    detail: "Stablecoin market order · tight surplus",
    query:
      "0xbcacdb87ce126ab836f7691c91303e42f3b40a2c9bfeeb653eff69ad30c96a671c70b7100650c01af96b708d1a0e8890ec67fd816b2573e1",
  },
  {
    id: "usdc-usdt-batch",
    network: "mainnet",
    kind: "transaction",
    title: "Batch · 2 USDC → USDT orders",
    detail: "Settlement hash · two orders, one auction",
    query: "0x1a126e185d076879497a6df6f0c429a2a2dc519dc73534a0c49ea7a59759fe3b",
  },
];
