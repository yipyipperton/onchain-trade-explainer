function groupInteger(value: string): string {
  return value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

function assemble(negative: boolean, whole: bigint, frac: bigint, fracDigits: number, trim: boolean): string {
  const wholeStr = groupInteger(whole.toString());
  if (fracDigits <= 0) return negative ? `-${wholeStr}` : wholeStr;
  let fracStr = frac.toString().padStart(fracDigits, "0");
  if (trim) fracStr = fracStr.replace(/0+$/, "");
  const body = fracStr ? `${wholeStr}.${fracStr}` : wholeStr;
  return negative ? `-${body}` : body;
}

/** Format an integer amount that has `decimals` fractional digits. Rounds half up. */
export function formatUnits(amount: bigint, decimals: number, maxDecimals = 8): string {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 255) {
    throw new Error(`Invalid decimals: ${decimals}`);
  }
  if (!Number.isInteger(maxDecimals) || maxDecimals < 0 || maxDecimals > 18) {
    throw new Error(`Invalid maxDecimals: ${maxDecimals}`);
  }
  const negative = amount < 0n;
  let value = negative ? -amount : amount;
  let digits = decimals;
  if (decimals > maxDecimals) {
    const factor = 10n ** BigInt(decimals - maxDecimals);
    value = (value + factor / 2n) / factor;
    digits = maxDecimals;
  }
  const scale = 10n ** BigInt(digits);
  return assemble(negative, value / scale, value % scale, digits, true);
}

/**
 * Format numerator/denominator as a decimal, accounting for each side's token decimals.
 * Returns null when the denominator is zero.
 */
export function formatRatio(
  numerator: bigint,
  numeratorDecimals: number,
  denominator: bigint,
  denominatorDecimals: number,
  maxDecimals = 8,
): string | null {
  if (denominator === 0n) return null;
  const negative = numerator < 0n !== denominator < 0n;
  const num = numerator < 0n ? -numerator : numerator;
  const den = denominator < 0n ? -denominator : denominator;
  const scale = 10n ** BigInt(maxDecimals);
  const scaledNum = num * scale * 10n ** BigInt(denominatorDecimals);
  const scaledDen = den * 10n ** BigInt(numeratorDecimals);
  if (scaledDen === 0n) return null;
  const rounded = (scaledNum + scaledDen / 2n) / scaledDen;
  return assemble(negative, rounded / scale, rounded % scale, maxDecimals, true);
}

/** `numerator / denominator` as a percentage with a fixed number of decimal places. */
export function formatPercent(numerator: bigint, denominator: bigint, decimals = 2): string | null {
  if (denominator === 0n) return null;
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  const scale = 10n ** BigInt(decimals);
  const rounded = (n * 100n * scale + d / 2n) / d;
  const frac = (rounded % scale).toString().padStart(decimals, "0");
  return `${negative ? "-" : ""}${rounded / scale}.${frac}%`;
}

export function formatSignedPercent(numerator: bigint, denominator: bigint): string | null {
  const text = formatPercent(numerator, denominator);
  if (!text || text.startsWith("-") || numerator === 0n) return text;
  return `+${text}`;
}

/** Basis points (100 bps = 1%) as a human percentage. */
export function formatBips(bips: number): string {
  if (!Number.isFinite(bips)) return "—";
  const pct = bips / 100;
  const text = Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
  return `${text}%`;
}

export function formatInteger(value: number | bigint): string {
  return groupInteger(value.toString());
}

/** Short relative time for a feed row: "just now", "45s ago", "2m ago", "3h ago". */
export function formatTimeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "—";
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "—";
  const seconds = Math.max(0, Math.round((now - then) / 1000));
  if (seconds < 10) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

export function formatTimestamp(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} UTC`;
}

/** uint32 max is the CoW sentinel for "no expiry" (common on ETH-flow orders). */
export function formatValidTo(validTo: number): string | null {
  if (!Number.isFinite(validTo) || validTo <= 0) return null;
  if (validTo >= 4_294_967_295 || validTo > 4_102_444_800) return null;
  return formatTimestamp(new Date(validTo * 1000).toISOString());
}

export function shortenAddress(address: string, left = 6, right = 4): string {
  const value = address.trim();
  if (value.length <= left + right + 1) return value;
  return `${value.slice(0, left)}…${value.slice(-right)}`;
}

export function toBigInt(value: string | number | bigint | null | undefined): bigint {
  if (typeof value === "bigint") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return 0n;
    return BigInt(Math.trunc(value));
  }
  if (typeof value !== "string") return 0n;
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return 0n;
  return BigInt(trimmed);
}
