import type { NetworkId } from "./networks";

export type Tone = "good" | "neutral" | "warn" | "bad";

export type Quality = "improved" | "at-limit" | "worse" | "unfilled";

export interface Badge {
  label: string;
  tone: Tone;
}

export interface Stat {
  label: string;
  value: string;
  hint?: string;
  tone?: Tone;
}

export interface DetailRow {
  label: string;
  value: string;
}

export interface Section {
  id: string;
  title: string;
  paragraphs: string[];
  rows?: DetailRow[];
}

export interface LinkItem {
  label: string;
  href: string;
}

export interface Explanation {
  headline: string;
  lede: string;
  quality: Quality;
  badges: Badge[];
  takeaways: string[];
  stats: Stat[];
  sections: Section[];
  links: LinkItem[];
}

export interface ExplainedOrder {
  uid: string;
  owner: string;
  status: string;
  kind: "sell" | "buy";
  sellSymbol: string;
  buySymbol: string;
  explanation: Explanation;
  raw: {
    order: unknown;
    trades: unknown;
  };
}

export interface SettlementSummary {
  txHashes: string[];
  blockNumbers: number[];
  orderCount: number;
  auctionId: number | null;
  solverCount: number | null;
  winningSolver: string | null;
  auctionOrderCount: number | null;
}

export interface TradeReport {
  network: NetworkId;
  networkName: string;
  chainId: number;
  query: string;
  queryKind: "order" | "transaction";
  alsoFoundOn: NetworkId[];
  settlement: SettlementSummary;
  overview: Explanation | null;
  orders: ExplainedOrder[];
  fetchedAt: string;
}

export interface AiResult {
  mode: "deterministic" | "openai" | "anthropic";
  aiAvailable: boolean;
  provider: "openai" | "anthropic" | null;
  model: string | null;
  text: string | null;
  notice: string;
}
