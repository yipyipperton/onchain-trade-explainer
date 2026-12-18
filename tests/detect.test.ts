import { describe, expect, it } from "vitest";
import { detectQuery } from "@/lib/detect";

const ORDER = `0x${"ab".repeat(56)}`;
const TX = `0x${"cd".repeat(32)}`;
const ADDRESS = `0x${"ef".repeat(20)}`;

describe("detectQuery", () => {
  it("recognizes an order UID with or without a 0x prefix", () => {
    expect(detectQuery(ORDER)).toEqual({ kind: "order", normalized: ORDER, message: null });
    expect(detectQuery(ORDER.slice(2).toUpperCase())).toEqual({
      kind: "order",
      normalized: ORDER,
      message: null,
    });
  });

  it("recognizes a settlement transaction hash and ignores surrounding whitespace", () => {
    expect(detectQuery(`  ${TX.toUpperCase()}  `)).toEqual({
      kind: "transaction",
      normalized: TX,
      message: null,
    });
  });

  it("rejects an address with a specific hint", () => {
    const result = detectQuery(ADDRESS);
    expect(result.kind).toBe("address");
    expect(result.message).toMatch(/20-byte address/);
  });

  it("rejects empty, non-hex, and wrong-length input", () => {
    expect(detectQuery("   ").kind).toBe("invalid");
    expect(detectQuery("not-a-hash").message).toMatch(/not hexadecimal/);
    const wrong = detectQuery(`0x${"aa".repeat(10)}`);
    expect(wrong.kind).toBe("invalid");
    expect(wrong.message).toMatch(/20 characters/);
  });
});
