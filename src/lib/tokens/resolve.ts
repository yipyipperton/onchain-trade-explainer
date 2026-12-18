import { NETWORKS, type NetworkId } from "../networks";
import { decodeAbiString, decodeUint } from "./erc20";
import { lookupKnown } from "./known";
import type { TokenInfo } from "./types";

const SYMBOL_SELECTOR = "0x95d89b41";
const DECIMALS_SELECTOR = "0x313ce567";
const NAME_SELECTOR = "0x06fdde03";

interface ListToken {
  chainId?: number;
  address?: string;
  symbol?: string;
  decimals?: number;
  name?: string;
}

let listPromise: Promise<Map<string, TokenInfo>> | null = null;
const rpcCache = new Map<string, TokenInfo>();

function listKey(chainId: number, address: string): string {
  return `${chainId}:${address.toLowerCase()}`;
}

async function fetchList(url: string): Promise<ListToken[]> {
  const response = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "onchain-trade-explainer" },
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) return [];
  const json = (await response.json()) as { tokens?: ListToken[] };
  return Array.isArray(json.tokens) ? json.tokens : [];
}

async function fetchLists(): Promise<Map<string, TokenInfo>> {
  const sources = ["https://files.cow.fi/tokens/CowSwap.json", "https://tokens.uniswap.org"];
  const batches = await Promise.all(sources.map((url) => fetchList(url).catch(() => [] as ListToken[])));
  const map = new Map<string, TokenInfo>();
  for (const batch of batches) {
    for (const token of batch) {
      if (
        typeof token.chainId !== "number" ||
        typeof token.address !== "string" ||
        typeof token.symbol !== "string" ||
        typeof token.decimals !== "number"
      ) {
        continue;
      }
      const address = token.address.toLowerCase();
      const key = listKey(token.chainId, address);
      if (map.has(key)) continue;
      map.set(key, {
        address,
        symbol: token.symbol,
        decimals: token.decimals,
        name: token.name || token.symbol,
        source: "list",
        uncertain: false,
      });
    }
  }
  return map;
}

function loadLists(): Promise<Map<string, TokenInfo>> {
  if (!listPromise) {
    listPromise = fetchLists().catch((error) => {
      listPromise = null;
      throw error;
    });
  }
  return listPromise;
}

async function listsOrEmpty(): Promise<Map<string, TokenInfo>> {
  try {
    return await Promise.race([
      loadLists(),
      new Promise<Map<string, TokenInfo>>((resolve) => {
        setTimeout(() => resolve(new Map()), 4_000);
      }),
    ]);
  } catch {
    return new Map();
  }
}

function rpcUrls(network: NetworkId): string[] {
  const override = process.env[NETWORKS[network].rpcEnvVar]?.trim();
  return override ? [override, ...NETWORKS[network].rpcUrls] : [...NETWORKS[network].rpcUrls];
}

async function ethCall(network: NetworkId, address: string, data: string): Promise<string | null> {
  let last = "RPC failed";
  for (const url of rpcUrls(network)) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "user-agent": "onchain-trade-explainer" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_call",
          params: [{ to: address, data }, "latest"],
        }),
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      const json = (await response.json()) as { result?: string; error?: { message?: string } };
      if (typeof json.result === "string") return json.result;
      last = json.error?.message ?? "RPC error";
    } catch (error) {
      last = error instanceof Error ? error.message : "RPC error";
    }
  }
  throw new Error(last);
}

export async function readErc20Metadata(
  network: NetworkId,
  address: string,
): Promise<{ symbol: string | null; decimals: number | null; name: string | null }> {
  const [symbolHex, decimalsHex, nameHex] = await Promise.all([
    ethCall(network, address, SYMBOL_SELECTOR).catch(() => null),
    ethCall(network, address, DECIMALS_SELECTOR).catch(() => null),
    ethCall(network, address, NAME_SELECTOR).catch(() => null),
  ]);
  const decimalsValue = decodeUint(decimalsHex);
  const decimals =
    decimalsValue !== null && decimalsValue >= 0n && decimalsValue <= 255n ? Number(decimalsValue) : null;
  return {
    symbol: decodeAbiString(symbolHex),
    decimals,
    name: decodeAbiString(nameHex),
  };
}

function unknownToken(address: string, decimals: number | null): TokenInfo {
  const shortened = `${address.slice(0, 6)}…${address.slice(-4)}`;
  return {
    address,
    symbol: shortened,
    decimals: decimals ?? 18,
    name: "Unknown token",
    source: "unknown",
    uncertain: true,
  };
}

async function resolveViaRpc(network: NetworkId, address: string): Promise<TokenInfo> {
  const cacheKey = `${network}:${address}`;
  const cached = rpcCache.get(cacheKey);
  if (cached) return cached;
  try {
    const meta = await readErc20Metadata(network, address);
    const info: TokenInfo = meta.symbol
      ? {
          address,
          symbol: meta.symbol,
          decimals: meta.decimals ?? 18,
          name: meta.name ?? meta.symbol,
          source: "rpc",
          uncertain: meta.decimals === null,
        }
      : unknownToken(address, meta.decimals);
    rpcCache.set(cacheKey, info);
    return info;
  } catch {
    const info = unknownToken(address, null);
    rpcCache.set(cacheKey, info);
    return info;
  }
}

export async function resolveTokens(network: NetworkId, addresses: string[]): Promise<Map<string, TokenInfo>> {
  const map = new Map<string, TokenInfo>();
  const pending: string[] = [];
  for (const raw of addresses) {
    const address = raw.toLowerCase();
    if (map.has(address)) continue;
    const known = lookupKnown(network, address);
    if (known) map.set(address, known);
    else pending.push(address);
  }
  if (pending.length === 0) return map;

  const lists = await listsOrEmpty();
  const chainId = NETWORKS[network].chainId;
  const unresolved: string[] = [];
  for (const address of pending) {
    const listed = lists.get(listKey(chainId, address));
    if (listed) map.set(address, listed);
    else unresolved.push(address);
  }
  await Promise.all(
    unresolved.map(async (address) => {
      map.set(address, await resolveViaRpc(network, address));
    }),
  );
  return map;
}
