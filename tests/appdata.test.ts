import { describe, expect, it } from "vitest";
import { describeFeePolicy, displayAppCode, parseAppData } from "@/lib/cow/appdata";

describe("parseAppData", () => {
  it("reads a stringified app document with an array partner fee", () => {
    const meta = parseAppData(
      JSON.stringify({
        appCode: "Trust wallet",
        metadata: {
          orderClass: { orderClass: "market" },
          partnerFee: [{ volumeBps: 70, recipient: "0xea5B5991f761Ced44Ffa99bEaCb72d691ee334ec" }],
          quote: { slippageBips: 200 },
          hooks: { pre: [{ target: "0x1111111111111111111111111111111111111111", dappId: "cow-sdk://flashloans" }] },
        },
      }),
    );
    expect(meta.appCode).toBe("Trust wallet");
    expect(meta.orderClass).toBe("market");
    expect(meta.slippageBips).toBe(200);
    expect(meta.partnerFeeBps).toBe(70);
    expect(meta.hooks).toEqual([
      { target: "0x1111111111111111111111111111111111111111", dappId: "cow-sdk://flashloans", side: "pre" },
    ]);
  });

  it("reads an object partner fee and ignores invalid JSON", () => {
    expect(parseAppData({ metadata: { partnerFee: { volumeBps: 25, recipient: "0xabc" } } }).partnerFeeBps).toBe(25);
    expect(parseAppData("{not json").appCode).toBeNull();
    expect(parseAppData(null).hooks).toEqual([]);
  });
});

describe("fee policy labels and app codes", () => {
  it("names volume and price-improvement policies", () => {
    expect(describeFeePolicy({ volume: { factor: 0.0002 } })).toBe("Volume fee (0.02%)");
    expect(describeFeePolicy({ volume: { factor: 0.007 } })).toBe("Volume fee (0.7%)");
    expect(describeFeePolicy({ priceImprovement: { factor: 0.5 } })).toBe(
      "Price-improvement fee (50% of surplus over the quote)",
    );
    expect(describeFeePolicy(null)).toBe("Protocol fee");
  });

  it("decodes base64 app codes and leaves plain names alone", () => {
    expect(displayAppCode("Ym90LTc=")).toBe("bot-7");
    expect(displayAppCode("CoW Swap")).toBe("CoW Swap");
    expect(displayAppCode(null)).toBeNull();
  });
});
