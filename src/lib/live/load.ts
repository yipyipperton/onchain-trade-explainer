import { noteCowRateLimit, paceCowRequest, readCowCache, rememberOrders, writeCowCache } from "../cow/gate";
import type { CowOrder } from "../cow/types";
import { COW_API_BASE, NETWORKS, type NetworkId } from "../networks";
import { LookupError } from "../errors";
import { resolveTokens } from "../tokens/resolve";
import { assembleLiveTrades } from "./assemble";
import {
  LIVE_CACHE_MIN_REFRESH_MS,
  LIVE_CACHE_STALE_MS,
  LIVE_CACHE_TTL_MS,
  LOG_RPC_PREFERENCE,
  LOG_WINDOW_SPANS,
  SETTLEMENT_CONTRACT,
  TRADE_TOPIC,
} from "./constants";
import { decodeTradeLog, type DecodedTrade, type RpcLog } from "./decode";
import type { LiveTradesResponse } from "./types";

const USER_AGENT = "onchain-trade-explainer";

export interface LiveDeps {
  fetchImpl?: typeof fetch;
  now?: () => number;
  /** Skip a fresh cache entry. A burst inside LIVE_CACHE_MIN_REFRESH_MS still hits the cache. */
  bypass?: boolean;
}

interface CacheEntry {
  storedAt: number;
  value: LiveTradesResponse;
}

const memory = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<LiveTradesResponse>>();

export function resetLiveTradeCache(): void {
  memory.clear();
  inflight.clear();
}

export function logRpcUrls(network: NetworkId): string[] {
  const preferred = [...LOG_RPC_PREFERENCE[network]];
  for (const url of NETWORKS[network].rpcUrls) {
    if (!preferred.includes(url)) preferred.push(url);
  }
  const override = process.env[NETWORKS[network].rpcEnvVar]?.trim();
  if (!override) return preferred;
  return [override, ...preferred.filter((url) => url !== override)];
}

function isCowOrder(value: unknown): value is CowOrder {
  if (!value || typeof value !== "object") return false;
  const order = value as Record<string, unknown>;
  return (
    typeof order.uid === "string" &&
    typeof order.sellToken === "string" &&
    typeof order.buyToken === "string" &&
    typeof order.sellAmount === "string" &&
    typeof order.buyAmount === "string" &&
    (order.kind === "sell" || order.kind === "buy")
  );
}

async function rpcRequest(url: string, method: string, params: unknown, fetchImpl: typeof fetch): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": USER_AGENT },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
  } catch (error) {
    const reason = error instanceof Error ? error.message : "network error";
    throw new Error(reason);
  }
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const json = (await response.json()) as { result?: unknown; error?: { message?: string } };
  if (json.error) throw new Error(json.error.message || "RPC error");
  if (!("result" in json)) throw new Error("RPC response had no result");
  return json.result;
}

async function readLogs(
  network: NetworkId,
  minTrades: number,
  fetchImpl: typeof fetch,
): Promise<{ trades: DecodedTrade[]; rpcUrl: string | null; span: number }> {
  const urls = logRpcUrls(network);
  let best: DecodedTrade[] = [];
  let bestUrl: string | null = null;
  let bestSpan = LOG_WINDOW_SPANS[network][0] ?? 0;
  let lastError = "no public RPC responded";
  let succeeded = false;

  for (const span of LOG_WINDOW_SPANS[network]) {
    const ordered: string[] = bestUrl ? [bestUrl, ...urls.filter((candidate) => candidate !== bestUrl)] : urls;
    for (const url of ordered) {
      try {
        const headValue = await rpcRequest(url, "eth_blockNumber", [], fetchImpl);
        if (typeof headValue !== "string" || !/^0x[0-9a-fA-F]+$/.test(headValue)) {
          throw new Error("eth_blockNumber returned an unexpected value");
        }
        const head = BigInt(headValue);
        const from = head > BigInt(span) ? head - BigInt(span) : 0n;
        const logs = await rpcRequest(
          url,
          "eth_getLogs",
          [
            {
              address: SETTLEMENT_CONTRACT,
              topics: [TRADE_TOPIC],
              fromBlock: `0x${from.toString(16)}`,
              toBlock: `0x${head.toString(16)}`,
            },
          ],
          fetchImpl,
        );
        if (!Array.isArray(logs)) throw new Error("eth_getLogs did not return a list");
        const decoded = logs
          .map((entry) => decodeTradeLog(entry as RpcLog))
          .filter((trade): trade is DecodedTrade => trade !== null);
        best = decoded;
        bestUrl = url;
        bestSpan = span;
        succeeded = true;
        break;
      } catch (error) {
        lastError = error instanceof Error ? error.message : "RPC error";
      }
    }
    if (succeeded && best.length >= minTrades) break;
  }

  if (!succeeded) {
    const detail = lastError.replace(/\s+/g, " ").slice(0, 180);
    throw new LookupError(`Could not read recent CoW settlements (${detail}).`, 502);
  }
  return { trades: best, rpcUrl: bestUrl, span: bestSpan };
}

async function blockTimestamps(
  url: string,
  blocks: number[],
  fetchImpl: typeof fetch,
): Promise<Map<number, number>> {
  const timestamps = new Map<number, number>();
  if (blocks.length === 0) return timestamps;

  const apply = (block: number, value: unknown) => {
    if (!value || typeof value !== "object") return;
    const timestamp = (value as { timestamp?: unknown }).timestamp;
    if (typeof timestamp !== "string" || !/^0x[0-9a-fA-F]+$/.test(timestamp)) return;
    const unix = Number(BigInt(timestamp));
    if (Number.isSafeInteger(unix)) timestamps.set(block, unix);
  };

  try {
    const payload = blocks.map((block, id) => ({
      jsonrpc: "2.0",
      id,
      method: "eth_getBlockByNumber",
      params: [`0x${block.toString(16)}`, false],
    }));
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json", "user-agent": USER_AGENT },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) {
      const json = (await response.json()) as unknown;
      const rows = Array.isArray(json) ? json : [json];
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const id = (row as { id?: unknown }).id;
        if (typeof id !== "number" || id < 0 || id >= blocks.length) continue;
        apply(blocks[id], (row as { result?: unknown }).result);
      }
    }
  } catch {
    // Fall through to one-by-one reads for whatever is still missing.
  }

  if (timestamps.size === blocks.length) return timestamps;
  for (const block of blocks) {
    if (timestamps.has(block)) continue;
    try {
      const result = await rpcRequest(url, "eth_getBlockByNumber", [`0x${block.toString(16)}`, false], fetchImpl);
      apply(block, result);
    } catch {
      // A missing timestamp still leaves a usable row.
    }
  }
  return timestamps;
}

const RATE_LIMITED = Symbol("rate-limited");

async function fetchSettlementOrders(
  network: NetworkId,
  txHash: string,
  fetchImpl: typeof fetch,
  stopped: () => boolean,
): Promise<CowOrder[] | null | typeof RATE_LIMITED> {
  if (stopped()) return null;
  const url = `${COW_API_BASE}/${network}/api/v1/transactions/${txHash}/orders`;
  const cached = readCowCache(url);
  if (cached && Array.isArray(cached.json)) {
    const orders = cached.json.filter(isCowOrder);
    rememberOrders(network, orders);
    return orders;
  }
  try {
    await paceCowRequest();
    if (stopped()) return null;
    const response = await fetchImpl(url, {
      headers: { accept: "application/json", "user-agent": USER_AGENT },
      cache: "no-store",
      signal: AbortSignal.timeout(4_500),
    });
    if (response.status === 404) return [];
    if (response.status === 429) {
      noteCowRateLimit(1_500);
      return RATE_LIMITED;
    }
    if (!response.ok) return null;
    const json = (await response.json()) as unknown;
    if (!Array.isArray(json)) return null;
    const orders = json.filter(isCowOrder);
    writeCowCache(url, 200, orders);
    rememberOrders(network, orders);
    return orders;
  } catch {
    return null;
  }
}

async function mapPool<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

async function loadLiveTrades(
  network: NetworkId,
  limit: number,
  fetchImpl: typeof fetch,
  now: number,
): Promise<LiveTradesResponse> {
  const { trades, rpcUrl } = await readLogs(network, limit, fetchImpl);
  const selectedPreview = [...trades].sort(
    (a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex,
  );
  const selected = selectedPreview.slice(0, limit);
  const blocks = [...new Set(selected.map((trade) => trade.blockNumber))];
  const txHashes = [...new Set(selected.map((trade) => trade.txHash))];
  const addresses = selected.flatMap((trade) => [trade.sellToken, trade.buyToken]);

  let stopEnrichment = false;
  const [timestamps, orderLists, tokens] = await Promise.all([
    rpcUrl ? blockTimestamps(rpcUrl, blocks, fetchImpl) : Promise.resolve(new Map<number, number>()),
    mapPool(txHashes, 2, async (txHash) => {
      const result = await fetchSettlementOrders(network, txHash, fetchImpl, () => stopEnrichment);
      if (result === RATE_LIMITED) {
        stopEnrichment = true;
        return null;
      }
      return result;
    }),
    resolveTokens(network, addresses).catch(() => new Map()),
  ]);

  const ordersByTx = new Map<string, CowOrder[] | null>();
  txHashes.forEach((txHash, index) => ordersByTx.set(txHash, orderLists[index] ?? null));

  return assembleLiveTrades({
    network,
    trades,
    limit,
    timestamps,
    ordersByTx,
    tokens,
    fetchedAt: new Date(now),
  });
}

function staleCopy(value: LiveTradesResponse): LiveTradesResponse {
  const reason = "Showing the last successful read because the latest refresh failed.";
  return {
    ...value,
    cached: true,
    stale: true,
    notice: value.notice ? `${value.notice} ${reason}` : reason,
  };
}

/**
 * Latest settled CoW trades for one network.
 * The public trades API cannot list recent fills without an owner or order UID,
 * so this reads `Trade` logs from the settlement contract and enriches them
 * from `GET /api/v1/transactions/{txHash}/orders`.
 */
export async function getLiveTrades(
  network: NetworkId,
  limit: number,
  deps: LiveDeps = {},
): Promise<LiveTradesResponse> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowFn = deps.now ?? Date.now;
  const key = `${network}:${limit}`;
  const now = nowFn();
  const hit = memory.get(key);
  const age = hit ? now - hit.storedAt : Number.POSITIVE_INFINITY;
  if (hit && age < LIVE_CACHE_TTL_MS && (!deps.bypass || age < LIVE_CACHE_MIN_REFRESH_MS)) {
    return { ...hit.value, cached: true };
  }

  const pending = inflight.get(key);
  if (pending) return pending;

  const job = (async () => {
    try {
      const value = await loadLiveTrades(network, limit, fetchImpl, nowFn());
      const stored = { ...value, cached: false, stale: false };
      memory.set(key, { storedAt: nowFn(), value: stored });
      return stored;
    } catch (error) {
      const cached = memory.get(key);
      if (cached && nowFn() - cached.storedAt < LIVE_CACHE_STALE_MS) return staleCopy(cached.value);
      throw error;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, job);
  return job;
}
