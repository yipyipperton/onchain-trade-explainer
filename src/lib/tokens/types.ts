export interface TokenInfo {
  address: string;
  symbol: string;
  decimals: number;
  name: string;
  source: "native" | "known" | "list" | "rpc" | "unknown";
  uncertain: boolean;
}
