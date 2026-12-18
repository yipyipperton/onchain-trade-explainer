import { TRADE_TOPIC } from "./constants";

export interface RpcLog {
  topics?: string[];
  data?: string;
  blockNumber?: string;
  transactionHash?: string;
  logIndex?: string;
}

export interface DecodedTrade {
  orderUid: string;
  owner: string;
  sellToken: string;
  buyToken: string;
  sellAmount: bigint;
  buyAmount: bigint;
  feeAmount: bigint;
  txHash: string;
  blockNumber: number;
  logIndex: number;
}

function normalizeHex(value: string | undefined, bytes: number): string | null {
  if (!value || typeof value !== "string") return null;
  const hex = value.startsWith("0x") || value.startsWith("0X") ? value.slice(2) : value;
  if (hex.length !== bytes * 2 || !/^[0-9a-fA-F]+$/.test(hex)) return null;
  return `0x${hex.toLowerCase()}`;
}

function wordUint(word: string): bigint | null {
  if (!/^[0-9a-fA-F]{64}$/.test(word)) return null;
  try {
    return BigInt(`0x${word}`);
  } catch {
    return null;
  }
}

function wordAddress(word: string): string | null {
  if (!/^[0-9a-fA-F]{64}$/.test(word)) return null;
  return `0x${word.slice(24).toLowerCase()}`;
}

/**
 * Decode one GPv2Settlement `Trade` log.
 * Non-indexed data is sellToken, buyToken, sellAmount, buyAmount, feeAmount, then the dynamic order UID.
 * Returns null when the log is not that event or the payload is truncated.
 */
export function decodeTradeLog(log: RpcLog | null | undefined): DecodedTrade | null {
  if (!log) return null;
  const topics = Array.isArray(log.topics) ? log.topics : [];
  if (topics.length < 2 || topics[0]?.toLowerCase() !== TRADE_TOPIC) return null;
  const owner = normalizeHex(topics[1], 32);
  if (!owner) return null;
  const ownerAddress = `0x${owner.slice(-40)}`;

  if (typeof log.data !== "string") return null;
  const data = log.data.startsWith("0x") || log.data.startsWith("0X") ? log.data.slice(2) : log.data;
  if (data.length < 64 * 7 || data.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(data)) return null;

  const word = (index: number) => data.slice(index * 64, index * 64 + 64);
  const sellToken = wordAddress(word(0));
  const buyToken = wordAddress(word(1));
  const sellAmount = wordUint(word(2));
  const buyAmount = wordUint(word(3));
  const feeAmount = wordUint(word(4));
  const offset = wordUint(word(5));
  if (!sellToken || !buyToken || sellAmount === null || buyAmount === null || feeAmount === null || offset === null) {
    return null;
  }
  if (offset > BigInt(Number.MAX_SAFE_INTEGER) || offset % 32n !== 0n) return null;
  const lenPos = Number(offset) / 32;
  if ((lenPos + 1) * 64 > data.length) return null;
  const length = wordUint(word(lenPos));
  if (length !== 56n) return null;
  const start = (lenPos + 1) * 64;
  const uidHex = data.slice(start, start + 112);
  if (!/^[0-9a-fA-F]{112}$/.test(uidHex)) return null;

  const txHash = normalizeHex(log.transactionHash, 32);
  const blockNumber = hexToNumber(log.blockNumber);
  const logIndex = hexToNumber(log.logIndex);
  if (!txHash || blockNumber === null || logIndex === null) return null;

  return {
    orderUid: `0x${uidHex.toLowerCase()}`,
    owner: ownerAddress,
    sellToken,
    buyToken,
    sellAmount,
    buyAmount,
    feeAmount,
    txHash,
    blockNumber,
    logIndex,
  };
}

export function hexToNumber(value: string | undefined): number | null {
  if (!value || typeof value !== "string") return null;
  const hex = value.startsWith("0x") || value.startsWith("0X") ? value : `0x${value}`;
  if (!/^0x[0-9a-fA-F]+$/.test(hex)) return null;
  const parsed = Number(BigInt(hex));
  if (!Number.isSafeInteger(parsed)) return null;
  return parsed;
}
