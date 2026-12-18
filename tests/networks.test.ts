import { describe, expect, it } from "vitest";
import { EXAMPLES } from "@/lib/examples";
import { detectQuery } from "@/lib/detect";
import { cowExplorerOrderUrl, parseNetwork } from "@/lib/networks";

describe("network aliases", () => {
  it("accepts API slugs and friendly names", () => {
    expect(parseNetwork("ethereum")).toBe("mainnet");
    expect(parseNetwork("GNOSIS")).toBe("xdai");
    expect(parseNetwork("arb1")).toBe("arbitrum_one");
    expect(parseNetwork("8453")).toBe("base");
    expect(parseNetwork("auto")).toBe("auto");
    expect(parseNetwork("solana")).toBeNull();
    expect(parseNetwork(null)).toBeNull();
  });

  it("builds a mainnet CoW Explorer link without a chain prefix", () => {
    expect(cowExplorerOrderUrl("mainnet", "0xabc")).toBe("https://explorer.cow.fi/orders/0xabc");
    expect(cowExplorerOrderUrl("xdai", "0xabc")).toBe("https://explorer.cow.fi/gc/orders/0xabc");
  });
});

describe("pinned examples", () => {
  it("are real-shaped ids of the kind the chip claims", () => {
    expect(EXAMPLES).toHaveLength(4);
    for (const example of EXAMPLES) {
      expect(example.network).toBe("mainnet");
      expect(detectQuery(example.query).kind).toBe(example.kind);
    }
  });
});
