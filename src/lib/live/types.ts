import type { NetworkId } from "../networks";

export interface LiveTrade {
  orderUid: string;
  owner: string;
  txHash: string;
  blockNumber: number;
  logIndex: number;
  /** ISO time of the settlement block, when the RPC returned one. */
  timestamp: string | null;
  sellSymbol: string;
  buySymbol: string;
  /** Human-readable fill size, without the symbol. */
  sellAmount: string;
  buyAmount: string;
  sellAmountRaw: string;
  buyAmountRaw: string;
  /** Signed surplus versus the limit for this fill, including the symbol. Null when the order book has not indexed it. */
  surplus: string | null;
  surplusPercent: string | null;
  /** Trade events in the same settlement transaction. */
  batchSize: number;
}

export interface LiveTradesResponse {
  network: NetworkId;
  networkName: string;
  chainId: number;
  settlementContract: string;
  fetchedAt: string;
  cached: boolean;
  stale: boolean;
  trades: LiveTrade[];
  notice: string | null;
}
