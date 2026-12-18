import type { NetworkId } from "../networks";

/**
 * GPv2Settlement. Same CREATE2 address on every supported chain.
 * https://docs.cow.fi/cow-protocol/reference/contracts/core
 */
export const SETTLEMENT_CONTRACT = "0x9008D19f58AAbD9eD0D60971565AA8510560ab41";

/** keccak256("Trade(address,address,address,uint256,uint256,uint256,bytes)") */
export const TRADE_TOPIC = "0xa07a543ab8a018198e99ca0184c93fe9050a79400a0a723441f84de1d972cc17";

export const LIVE_TRADE_MIN = 8;
export const LIVE_TRADE_MAX = 15;
export const LIVE_TRADE_DEFAULT = 12;

/** Fresh responses are reused for this long. Manual refresh can skip it after the minimum. */
export const LIVE_CACHE_TTL_MS = 20_000;
export const LIVE_CACHE_MIN_REFRESH_MS = 5_000;
/** If a refresh fails, keep serving the last good payload for this long. */
export const LIVE_CACHE_STALE_MS = 5 * 60_000;

/**
 * Block spans tried in order until there are enough Trade logs.
 * Tuned against public RPCs: wide enough for a quiet stretch, small enough that
 * eth_getLogs stays fast. Mainnet settles often, so the first span is short.
 */
export const LOG_WINDOW_SPANS: Record<NetworkId, readonly number[]> = {
  mainnet: [100, 400],
  xdai: [2_000, 8_000],
  arbitrum_one: [4_000, 12_000],
  base: [1_500, 6_000],
};

/**
 * Endpoints that accepted recent eth_getLogs without an API key.
 * Arbitrum's publicnode deployment rejects log queries as archive calls, so the
 * official RPC stays first there. Base's official RPC rate-limits quickly, so
 * publicnode goes first. Env overrides are still prepended at call time.
 */
export const LOG_RPC_PREFERENCE: Record<NetworkId, readonly string[]> = {
  mainnet: ["https://ethereum-rpc.publicnode.com", "https://1rpc.io/eth"],
  xdai: ["https://gnosis-rpc.publicnode.com", "https://rpc.gnosischain.com"],
  arbitrum_one: ["https://arb1.arbitrum.io/rpc", "https://arbitrum-one-rpc.publicnode.com"],
  base: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
};
