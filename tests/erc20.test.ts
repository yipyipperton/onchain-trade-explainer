import { describe, expect, it } from "vitest";
import { decodeAbiString, decodeUint } from "@/lib/tokens/erc20";

describe("ABI decoders", () => {
  it("decodes a dynamic string and a bytes32 symbol", () => {
    const usdc =
      "0x" +
      "0000000000000000000000000000000000000000000000000000000000000020" +
      "0000000000000000000000000000000000000000000000000000000000000004" +
      "5553444300000000000000000000000000000000000000000000000000000000";
    expect(decodeAbiString(usdc)).toBe("USDC");
    expect(decodeAbiString(`0x${"4d4b52".padEnd(64, "0")}`)).toBe("MKR");
  });

  it("decodes decimals and rejects garbage", () => {
    expect(decodeUint("0x06")).toBe(6n);
    expect(decodeUint(`0x${"0".repeat(63)}6`)).toBe(6n);
    expect(decodeAbiString("0x")).toBeNull();
    expect(decodeAbiString("0x1234")).toBeNull();
    expect(decodeUint("nope")).toBeNull();
  });
});
