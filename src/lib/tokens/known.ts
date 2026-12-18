import { NATIVE_TOKEN_ADDRESS, NETWORKS, type NetworkId } from "../networks";
import type { TokenInfo } from "./types";

interface KnownToken {
  address: string;
  symbol: string;
  decimals: number;
  name: string;
}

const MAINNET: KnownToken[] = [
  { address: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
  { address: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48", symbol: "USDC", decimals: 6, name: "USD Coin" },
  { address: "0xdac17f958d2ee523a2206206994597c13d831ec7", symbol: "USDT", decimals: 6, name: "Tether USD" },
  { address: "0x6b175474e89094c44da98b954eedeac495271d0f", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
  { address: "0x2260fac5e5542a773aa44fbcfedf7c193bc2c599", symbol: "WBTC", decimals: 8, name: "Wrapped BTC" },
  { address: "0x7f39c581f595b53c5cb19bd0b3f8da6c935e2ca0", symbol: "wstETH", decimals: 18, name: "Wrapped liquid staked Ether 2.0" },
  { address: "0x4c9edd5852cd905f086c759e8383e09bff1e68b3", symbol: "USDe", decimals: 18, name: "USDe" },
  { address: "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f", symbol: "GHO", decimals: 18, name: "GHO" },
  { address: "0xdef1ca1fb7fbcdc777520aa7f396b4e015f497ab", symbol: "COW", decimals: 18, name: "CoW Protocol Token" },
  { address: "0xae78736cd615f374d3085123a210448e74fc6393", symbol: "rETH", decimals: 18, name: "Rocket Pool ETH" },
];

const GNOSIS: KnownToken[] = [
  { address: "0xe91d153e0b41518a2ce8dd3d7944fa863463a97d", symbol: "WXDAI", decimals: 18, name: "Wrapped XDAI" },
  { address: "0xddafbb505ad214d7b80b1f830fccc89b60fb7a83", symbol: "USDC", decimals: 6, name: "USD Coin" },
  { address: "0x4ecaba5870353805a9f068101a40e0f32ed605c6", symbol: "USDT", decimals: 6, name: "Tether USD" },
  { address: "0x9c58bacc331c9aa871afd802db6379a98e80cedb", symbol: "GNO", decimals: 18, name: "Gnosis" },
  { address: "0x6a023ccd1ff6f2045c3309768ead9e68f978f6e1", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
  { address: "0x177127622c4a00f3d409b75571e12cb3c8973d3c", symbol: "COW", decimals: 18, name: "CoW Protocol Token" },
];

const ARBITRUM: KnownToken[] = [
  { address: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
  { address: "0xaf88d065e77c8cc2239327c5edb3a432268e5831", symbol: "USDC", decimals: 6, name: "USD Coin" },
  { address: "0xff970a61a04b1ca14834a43f5de4533ebddb5cc8", symbol: "USDC.e", decimals: 6, name: "Bridged USDC" },
  { address: "0xfd086bc7cd5c481dcc9c85ebe478a1c0b69fcbb9", symbol: "USDT", decimals: 6, name: "Tether USD" },
  { address: "0xda10009cbd5d07dd0cecc66161fc93d7c9000da1", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
];

const BASE: KnownToken[] = [
  { address: "0x4200000000000000000000000000000000000006", symbol: "WETH", decimals: 18, name: "Wrapped Ether" },
  { address: "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913", symbol: "USDC", decimals: 6, name: "USD Coin" },
  { address: "0x50c5725949a6f0c72e6c4a641f24049a917db0cb", symbol: "DAI", decimals: 18, name: "Dai Stablecoin" },
];

const BY_CHAIN: Record<number, KnownToken[]> = {
  1: MAINNET,
  100: GNOSIS,
  42161: ARBITRUM,
  8453: BASE,
};

function toInfo(token: KnownToken, source: TokenInfo["source"]): TokenInfo {
  return {
    address: token.address.toLowerCase(),
    symbol: token.symbol,
    decimals: token.decimals,
    name: token.name,
    source,
    uncertain: false,
  };
}

export function lookupKnown(network: NetworkId, address: string): TokenInfo | null {
  const normalized = address.toLowerCase();
  const config = NETWORKS[network];
  if (normalized === NATIVE_TOKEN_ADDRESS) {
    return {
      address: normalized,
      symbol: config.nativeSymbol,
      decimals: 18,
      name: config.nativeName,
      source: "native",
      uncertain: false,
    };
  }
  const found = (BY_CHAIN[config.chainId] ?? []).find((token) => token.address === normalized);
  return found ? toInfo(found, "known") : null;
}

export const STABLE_SYMBOLS = new Set([
  "USDC",
  "USDT",
  "DAI",
  "USDe",
  "GHO",
  "USDC.e",
  "GUSD",
  "LUSD",
  "FRAX",
  "crvUSD",
  "USDS",
  "WXDAI",
  "xDAI",
  "EURe",
]);
