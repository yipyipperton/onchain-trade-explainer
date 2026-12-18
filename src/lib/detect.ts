export type QueryKind = "order" | "transaction" | "address" | "invalid";

export interface Detection {
  kind: QueryKind;
  /** Lowercase 0x-prefixed hex when the input is a recognized shape. */
  normalized: string | null;
  message: string | null;
}

/**
 * Classify free-text input as a CoW order UID (56 bytes), a settlement
 * transaction hash (32 bytes), an address (20 bytes), or something we cannot look up.
 */
export function detectQuery(input: string): Detection {
  const trimmed = input.trim();
  if (!trimmed) {
    return {
      kind: "invalid",
      normalized: null,
      message: "Enter a CoW Protocol order UID or a settlement transaction hash.",
    };
  }

  const compact = trimmed.replace(/\s+/g, "");
  const hex = compact.slice(0, 2).toLowerCase() === "0x" ? compact.slice(2) : compact;
  if (!/^[0-9a-fA-F]+$/.test(hex)) {
    return {
      kind: "invalid",
      normalized: null,
      message: "That input is not hexadecimal. An order UID or transaction hash is a 0x-prefixed hex string.",
    };
  }

  const normalized = `0x${hex.toLowerCase()}`;
  if (hex.length === 64) return { kind: "transaction", normalized, message: null };
  if (hex.length === 112) return { kind: "order", normalized, message: null };
  if (hex.length === 40) {
    return {
      kind: "address",
      normalized,
      message:
        "That is a 20-byte address. Paste the order UID (56 bytes / 112 hex characters) or the settlement transaction hash (32 bytes / 64 hex characters).",
    };
  }

  return {
    kind: "invalid",
    normalized: null,
    message: `That hex string is ${hex.length} characters long. An order UID is 112 hex characters and a transaction hash is 64.`,
  };
}
