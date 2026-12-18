import { afterEach, describe, expect, it, vi } from "vitest";
import { resetCowGate } from "@/lib/cow/gate";
import { TRADE_TOPIC } from "@/lib/live/constants";
import { decodeTradeLog, type RpcLog } from "@/lib/live/decode";
import { assembleLiveTrades } from "@/lib/live/assemble";
import { getLiveTrades, resetLiveTradeCache } from "@/lib/live/load";
import { parseLiveTradesQuery } from "@/lib/live/query";
import { formatTimeAgo } from "@/lib/format";
import type { CowOrder } from "@/lib/cow/types";
import type { DecodedTrade } from "@/lib/live/decode";
import type { TokenInfo } from "@/lib/tokens/types";
import { GET } from "@/app/api/live-trades/route";

const PAST_CACHE_MS = 30_000;

const USDT = "0xdac17f958d2ee523a2206206994597c13d831ec7";
const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
const WETH = "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2";
const OWNER = "0x4714ce6d8609f4cf8740f79c72d1947b90d108a8";
const UID = "0xeaeda436494ebdcebec6d1166fc2a3ac9abe8936fea2bf8c4985cb3d7cbc0e604714ce6d8609f4cf8740f79c72d1947b90d108a86b25873b";
const TX_A = "0x44e338678f7e7b71c264544c40cd205c2e122d4a776282ba912c0e6c985b704f";
const TX_B = "0xd2955334b86d027d68de517d3ba8dc3d3ff1f135b1ea81d02554e4e62bb07d17";

function word(value: string): string {
  return value.replace(/^0x/i, "").toLowerCase().padStart(64, "0");
}

function encodeTrade(input: {
  owner: string;
  sellToken: string;
  buyToken: string;
  sellAmount: bigint;
  buyAmount: bigint;
  feeAmount?: bigint;
  orderUid: string;
  txHash: string;
  blockNumber: number;
  logIndex: number;
}): RpcLog {
  const uid = input.orderUid.replace(/^0x/i, "");
  const head = [
    word(input.sellToken),
    word(input.buyToken),
    word(input.sellAmount.toString(16)),
    word(input.buyAmount.toString(16)),
    word((input.feeAmount ?? 0n).toString(16)),
    word((192).toString(16)),
  ].join("");
  const tail = word((56).toString(16)) + uid.toLowerCase().padEnd(128, "0");
  return {
    topics: [TRADE_TOPIC, `0x${word(input.owner)}`],
    data: `0x${head}${tail}`,
    transactionHash: input.txHash,
    blockNumber: `0x${input.blockNumber.toString(16)}`,
    logIndex: `0x${input.logIndex.toString(16)}`,
  };
}

function trade(partial: Partial<DecodedTrade> & Pick<DecodedTrade, "txHash" | "blockNumber" | "logIndex">): DecodedTrade {
  return {
    orderUid: UID,
    owner: OWNER,
    sellToken: USDC,
    buyToken: WETH,
    sellAmount: 1_000_000n,
    buyAmount: 1_250_000_000_000_000n,
    feeAmount: 0n,
    ...partial,
  };
}

function token(address: string, symbol: string, decimals: number): TokenInfo {
  return { address, symbol, decimals, name: symbol, source: "known", uncertain: false };
}

function order(uid: string, overrides: Partial<CowOrder> = {}): CowOrder {
  return {
    uid,
    owner: OWNER,
    sellToken: USDC,
    buyToken: WETH,
    sellAmount: "1000000",
    buyAmount: "1000000000000000",
    kind: "sell",
    ...overrides,
  };
}

afterEach(() => {
  resetLiveTradeCache();
  resetCowGate();
  vi.unstubAllGlobals();
});

describe("decodeTradeLog", () => {
  it("reads a GPv2Settlement Trade log", () => {
    const decoded = decodeTradeLog(
      encodeTrade({
        owner: OWNER,
        sellToken: USDT,
        buyToken: USDC,
        sellAmount: 173_333_333n,
        buyAmount: 173_312_656n,
        orderUid: UID,
        txHash: TX_A,
        blockNumber: 26659278,
        logIndex: 635,
      }),
    );
    expect(decoded).toMatchObject({
      orderUid: UID,
      owner: OWNER,
      sellToken: USDT,
      buyToken: USDC,
      sellAmount: 173_333_333n,
      buyAmount: 173_312_656n,
      feeAmount: 0n,
      txHash: TX_A,
      blockNumber: 26659278,
      logIndex: 635,
    });
  });

  it("rejects a log that is not a 56-byte order UID trade", () => {
    const log = encodeTrade({
      owner: OWNER,
      sellToken: USDT,
      buyToken: USDC,
      sellAmount: 1n,
      buyAmount: 1n,
      orderUid: UID,
      txHash: TX_A,
      blockNumber: 1,
      logIndex: 1,
    });
    expect(decodeTradeLog({ ...log, topics: ["0x" + "ab".repeat(32), log.topics?.[1] ?? ""] })).toBeNull();
    expect(decodeTradeLog({ ...log, data: "0x1234" })).toBeNull();
    expect(decodeTradeLog(null)).toBeNull();
  });
});

describe("assembleLiveTrades", () => {
  const tokens = new Map<string, TokenInfo>([
    [USDC, token(USDC, "USDC", 6)],
    [WETH, token(WETH, "WETH", 18)],
  ]);

  it("keeps the batch size of a settlement even when only one of its fills is shown", () => {
    const sibling = trade({ txHash: TX_A, blockNumber: 10, logIndex: 1, orderUid: UID });
    const older = trade({
      txHash: TX_A,
      blockNumber: 10,
      logIndex: 2,
      orderUid: "0x" + "ab".repeat(56),
    });
    const newest = trade({
      txHash: TX_B,
      blockNumber: 11,
      logIndex: 1,
      orderUid: "0x" + "cd".repeat(56),
      sellAmount: 2n,
      buyAmount: 3n,
    });
    const body = assembleLiveTrades({
      network: "mainnet",
      trades: [sibling, older, newest],
      limit: 2,
      timestamps: new Map([[11, 1_700_000_000]]),
      ordersByTx: new Map(),
      tokens,
      fetchedAt: new Date("2026-12-18T19:40:00.000Z"),
    });
    expect(body.trades.map((row) => row.txHash)).toEqual([TX_B, TX_A]);
    expect(body.trades[1]?.batchSize).toBe(2);
    expect(body.trades[0]?.batchSize).toBe(1);
    expect(body.trades[0]?.timestamp).toBe("2023-11-14T22:13:20.000Z");
    expect(body.trades[1]?.timestamp).toBeNull();
    expect(body.notice).toMatch(/order book has not indexed/i);
  });

  it("computes surplus for this fill against the signed limit", () => {
    const fill = trade({ txHash: TX_B, blockNumber: 20, logIndex: 4 });
    const body = assembleLiveTrades({
      network: "mainnet",
      trades: [fill],
      limit: 12,
      timestamps: new Map([[20, 1_797_622_475]]),
      ordersByTx: new Map([[TX_B, [order(UID)]]]),
      tokens,
      fetchedAt: new Date("2026-12-18T19:40:00.000Z"),
    });
    expect(body.trades[0]).toMatchObject({
      sellSymbol: "USDC",
      buySymbol: "WETH",
      sellAmount: "1",
      buyAmount: "0.00125",
      surplus: "+0.00025 WETH",
      surplusPercent: "+25.00%",
      batchSize: 1,
    });
    expect(body.notice).toBeNull();
  });

  it("omits a percent that rounds to zero while keeping the token surplus", () => {
    const fill = trade({
      txHash: TX_B,
      blockNumber: 21,
      logIndex: 1,
      sellToken: USDC,
      buyToken: USDC,
      sellAmount: 115_000_000n,
      buyAmount: 115_000_480n,
    });
    const body = assembleLiveTrades({
      network: "mainnet",
      trades: [fill],
      limit: 8,
      timestamps: new Map(),
      ordersByTx: new Map([
        [
          TX_B,
          [
            order(UID, {
              sellToken: USDC,
              buyToken: USDC,
              sellAmount: "115000000",
              buyAmount: "115000000",
            }),
          ],
        ],
      ]),
      tokens,
      fetchedAt: new Date("2026-12-18T19:40:00.000Z"),
    });
    expect(body.trades[0]?.surplus).toBe("+0.00048 USDC");
    expect(body.trades[0]?.surplusPercent).toBeNull();
  });
});

describe("formatTimeAgo", () => {
  const now = Date.parse("2026-12-18T19:40:00.000Z");

  it("formats the feed's relative times", () => {
    expect(formatTimeAgo(new Date(now - 5_000).toISOString(), now)).toBe("just now");
    expect(formatTimeAgo(new Date(now - 45_000).toISOString(), now)).toBe("45s ago");
    expect(formatTimeAgo(new Date(now - 120_000).toISOString(), now)).toBe("2m ago");
    expect(formatTimeAgo(new Date(now - 3_600_000).toISOString(), now)).toBe("1h ago");
    expect(formatTimeAgo(null, now)).toBe("—");
  });
});

describe("parseLiveTradesQuery", () => {
  it("defaults to mainnet and accepts friendly names", () => {
    const defaults = parseLiveTradesQuery(new URLSearchParams());
    const gnosis = parseLiveTradesQuery(new URLSearchParams("network=gnosis&limit=8&refresh=1"));
    const auto = parseLiveTradesQuery(new URLSearchParams("network=auto"));
    expect(defaults.ok && defaults.value).toMatchObject({ network: "mainnet", limit: 12, refresh: false });
    expect(gnosis.ok && gnosis.value).toMatchObject({ network: "xdai", limit: 8, refresh: true });
    expect(auto.ok && auto.value.network).toBe("mainnet");
  });

  it("rejects an unknown network and an out-of-range limit", () => {
    expect(parseLiveTradesQuery(new URLSearchParams("network=solana")).ok).toBe(false);
    expect(parseLiveTradesQuery(new URLSearchParams("limit=3")).ok).toBe(false);
    expect(parseLiveTradesQuery(new URLSearchParams("limit=16")).ok).toBe(false);
  });
});

describe("GET /api/live-trades", () => {
  it("returns 400 for an unknown network without calling an RPC", async () => {
    const response = await GET(new Request("http://localhost/api/live-trades?network=solana"));
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/unknown network/i);
  });
});

describe("getLiveTrades", () => {
  function json(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }

  it("fails over to the next RPC, then serves a short-lived cache", async () => {
    const log = encodeTrade({
      owner: OWNER,
      sellToken: USDT,
      buyToken: USDC,
      sellAmount: 173_333_333n,
      buyAmount: 173_312_656n,
      orderUid: UID,
      txHash: TX_A,
      blockNumber: 100,
      logIndex: 2,
    });
    let calls = 0;
    let clock = 1_000_000;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls += 1;
      const url = String(input);
      const payload = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      if (url.includes("ethereum-rpc.publicnode.com")) {
        const method = payload && !Array.isArray(payload) ? (payload as { method?: string }).method : "";
        if (method === "eth_blockNumber") return json({ result: "0x200" });
        return json({ error: { message: "rate limited" } });
      }
      if (url.includes("1rpc.io")) {
        if (Array.isArray(payload)) {
          return json(payload.map((call: { id: number }) => ({ jsonrpc: "2.0", id: call.id, result: { timestamp: "0x6789abcd" } })));
        }
        const method = payload && typeof payload === "object" ? (payload as { method?: string }).method : "";
        if (method === "eth_blockNumber") return json({ result: "0x200" });
        if (method === "eth_getLogs") return json({ result: [log] });
        if (method === "eth_getBlockByNumber") return json({ result: { timestamp: "0x6789abcd" } });
      }
      if (url.includes("api.cow.fi")) {
        return json([
          order(UID, {
            sellToken: USDT,
            buyToken: USDC,
            sellAmount: "173333333",
            buyAmount: "170000000",
          }),
        ]);
      }
      throw new Error(`unexpected fetch ${url}`);
    });

    const first = await getLiveTrades("mainnet", 12, { fetchImpl, now: () => clock });
    expect(first.cached).toBe(false);
    expect(first.trades).toHaveLength(1);
    expect(first.trades[0]).toMatchObject({
      sellSymbol: "USDT",
      buySymbol: "USDC",
      sellAmount: "173.333333",
      txHash: TX_A,
      batchSize: 1,
    });
    expect(first.trades[0]?.surplus?.startsWith("+")).toBe(true);
    const afterFirst = calls;

    clock += 1_000;
    const second = await getLiveTrades("mainnet", 12, { fetchImpl, now: () => clock });
    expect(second.cached).toBe(true);
    expect(calls).toBe(afterFirst);

    clock += 6_000;
    const refreshed = await getLiveTrades("mainnet", 12, { fetchImpl, now: () => clock, bypass: true });
    expect(refreshed.cached).toBe(false);
    expect(calls).toBeGreaterThan(afterFirst);
  });

  it("returns the last good payload when a later refresh fails", async () => {
    const log = encodeTrade({
      owner: OWNER,
      sellToken: USDT,
      buyToken: USDC,
      sellAmount: 1n,
      buyAmount: 1n,
      orderUid: UID,
      txHash: TX_A,
      blockNumber: 5,
      logIndex: 1,
    });
    let fail = false;
    let clock = 5_000_000;
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (fail) throw new Error("rpc down");
      const url = String(input);
      const payload = init?.body ? (JSON.parse(String(init.body)) as { method?: string } | { id: number }[]) : null;
      if (url.includes("publicnode")) {
        const method = payload && !Array.isArray(payload) ? payload.method : "";
        if (method === "eth_getLogs") return json({ error: { message: "no" } });
        return json({ result: "0x20" });
      }
      if (Array.isArray(payload)) {
        return json(payload.map((call) => ({ jsonrpc: "2.0", id: call.id, result: { timestamp: "0x10" } })));
      }
      if (url.includes("1rpc.io")) {
        if (payload && !Array.isArray(payload) && payload.method === "eth_getLogs") return json({ result: [log] });
        return json({ result: "0x20" });
      }
      if (url.includes("api.cow.fi")) return json([]);
      throw new Error(`unexpected fetch ${url}`);
    });

    const first = await getLiveTrades("mainnet", 12, { fetchImpl, now: () => clock });
    expect(first.trades).toHaveLength(1);
    fail = true;
    clock += PAST_CACHE_MS;
    const stale = await getLiveTrades("mainnet", 12, { fetchImpl, now: () => clock });
    expect(stale.stale).toBe(true);
    expect(stale.trades).toHaveLength(1);
    expect(stale.notice).toMatch(/last successful read/i);
  });
});
