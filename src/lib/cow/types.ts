export interface CowQuote {
  sellAmount?: string;
  buyAmount?: string;
  feeAmount?: string;
  solver?: string;
  verified?: boolean;
}

export interface EthFlowData {
  userValidTo?: number;
  refundTxHash?: string | null;
  isRefunded?: boolean;
}

export interface CowOrder {
  uid: string;
  owner: string;
  receiver?: string | null;
  sellToken: string;
  buyToken: string;
  sellAmount: string;
  buyAmount: string;
  executedSellAmount?: string;
  executedBuyAmount?: string;
  executedSellAmountBeforeFees?: string;
  executedFeeAmount?: string;
  executedFee?: string;
  executedFeeToken?: string;
  feeAmount?: string;
  kind: "sell" | "buy";
  partiallyFillable?: boolean;
  status?: string;
  class?: string;
  signingScheme?: string;
  validTo?: number;
  creationDate?: string;
  appData?: string;
  fullAppData?: string | Record<string, unknown> | null;
  invalidated?: boolean;
  isLiquidityOrder?: boolean;
  quote?: CowQuote | null;
  ethflowData?: EthFlowData | null;
  onchainUser?: string | null;
  settlementContract?: string;
}

export interface ProtocolFee {
  policy?: Record<string, unknown>;
  amount?: string;
  token?: string;
}

export interface CowTrade {
  blockNumber?: number;
  logIndex?: number;
  orderUid?: string;
  buyAmount?: string;
  sellAmount?: string;
  owner?: string;
  buyToken?: string;
  sellToken?: string;
  txHash?: string | null;
  executedProtocolFees?: ProtocolFee[];
}

export interface CompetitionSummary {
  auctionId: number | null;
  transactionHashes: string[];
  solverCount: number | null;
  winningSolver: string | null;
  auctionOrderCount: number | null;
}
