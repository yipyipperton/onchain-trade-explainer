export const NETWORK_IDS = ["mainnet", "xdai", "arbitrum_one", "base"] as const;
export type NetworkId = (typeof NETWORK_IDS)[number];
export type NetworkChoice = NetworkId | "auto";

export interface NetworkConfig {
  id: NetworkId;
  /** Human readable name. */
  name: string;
  /** Short label used in dense UI. */
  shortName: string;
  chainId: number;
  nativeSymbol: string;
  nativeName: string;
  /** Wrapped native token (what CoW orders actually trade when you "sell ETH"). */
  wrappedNative: string;
  /** Base URL of the block explorer (no trailing slash). */
  blockExplorer: string;
  /** Path prefix used by explorer.cow.fi for this network. */
  cowExplorerPrefix: string;
  /** Public JSON-RPC endpoints, tried in order. Can be overridden via env. */
  rpcUrls: string[];
  rpcEnvVar: string;
  accent: string;
}

export const NETWORKS: Record<NetworkId, NetworkConfig> = {
  mainnet: {
    id: "mainnet",
    name: "Ethereum Mainnet",
    shortName: "Ethereum",
    chainId: 1,
    nativeSymbol: "ETH",
    nativeName: "Ether",
    wrappedNative: "0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2",
    blockExplorer: "https://etherscan.io",
    cowExplorerPrefix: "",
    rpcUrls: ["https://ethereum-rpc.publicnode.com", "https://1rpc.io/eth"],
    rpcEnvVar: "RPC_URL_MAINNET",
    accent: "#627eea",
  },
  xdai: {
    id: "xdai",
    name: "Gnosis Chain",
    shortName: "Gnosis",
    chainId: 100,
    nativeSymbol: "xDAI",
    nativeName: "xDAI",
    wrappedNative: "0xe91d153e0b41518a2ce8dd3d7944fa863463a97d",
    blockExplorer: "https://gnosisscan.io",
    cowExplorerPrefix: "/gc",
    rpcUrls: ["https://rpc.gnosischain.com", "https://gnosis-rpc.publicnode.com"],
    rpcEnvVar: "RPC_URL_XDAI",
    accent: "#04795b",
  },
  arbitrum_one: {
    id: "arbitrum_one",
    name: "Arbitrum One",
    shortName: "Arbitrum",
    chainId: 42161,
    nativeSymbol: "ETH",
    nativeName: "Ether",
    wrappedNative: "0x82af49447d8a07e3bd95bd0d56f35241523fbab1",
    blockExplorer: "https://arbiscan.io",
    cowExplorerPrefix: "/arb1",
    rpcUrls: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
    rpcEnvVar: "RPC_URL_ARBITRUM_ONE",
    accent: "#28a0f0",
  },
  base: {
    id: "base",
    name: "Base",
    shortName: "Base",
    chainId: 8453,
    nativeSymbol: "ETH",
    nativeName: "Ether",
    wrappedNative: "0x4200000000000000000000000000000000000006",
    blockExplorer: "https://basescan.org",
    cowExplorerPrefix: "/base",
    rpcUrls: ["https://mainnet.base.org", "https://base-rpc.publicnode.com"],
    rpcEnvVar: "RPC_URL_BASE",
    accent: "#0052ff",
  },
};

export const NETWORK_LIST: NetworkConfig[] = NETWORK_IDS.map((id) => NETWORKS[id]);

/** Address CoW Protocol uses to represent the chain's native currency. */
export const NATIVE_TOKEN_ADDRESS = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

export const COW_API_BASE = "https://api.cow.fi";

export function isNetworkId(value: unknown): value is NetworkId {
  return typeof value === "string" && (NETWORK_IDS as readonly string[]).includes(value);
}

export function isNetworkChoice(value: unknown): value is NetworkChoice {
  return value === "auto" || isNetworkId(value);
}

/** Accepts the API slugs plus a few friendly aliases ("ethereum", "gnosis", "arbitrum", "arb1", "gc"). */
export function parseNetwork(value: string | null | undefined): NetworkChoice | null {
  if (!value) return null;
  const v = value.trim().toLowerCase();
  const aliases: Record<string, NetworkChoice> = {
    auto: "auto",
    mainnet: "mainnet",
    ethereum: "mainnet",
    eth: "mainnet",
    "1": "mainnet",
    xdai: "xdai",
    gnosis: "xdai",
    gc: "xdai",
    "100": "xdai",
    arbitrum_one: "arbitrum_one",
    arbitrum: "arbitrum_one",
    arb1: "arbitrum_one",
    "42161": "arbitrum_one",
    base: "base",
    "8453": "base",
  };
  return aliases[v] ?? null;
}

export function cowExplorerOrderUrl(network: NetworkId, uid: string): string {
  return `https://explorer.cow.fi${NETWORKS[network].cowExplorerPrefix}/orders/${uid}`;
}

export function cowExplorerTxUrl(network: NetworkId, txHash: string): string {
  return `https://explorer.cow.fi${NETWORKS[network].cowExplorerPrefix}/tx/${txHash}`;
}

export function blockExplorerTxUrl(network: NetworkId, txHash: string): string {
  return `${NETWORKS[network].blockExplorer}/tx/${txHash}`;
}

export function blockExplorerAddressUrl(network: NetworkId, address: string): string {
  return `${NETWORKS[network].blockExplorer}/address/${address}`;
}

export function blockExplorerTokenUrl(network: NetworkId, address: string): string {
  return `${NETWORKS[network].blockExplorer}/token/${address}`;
}
