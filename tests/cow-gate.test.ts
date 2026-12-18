import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchOrder } from "@/lib/cow/client";
import { cowOrderUrl, readCowCache, rememberOrders, resetCowGate } from "@/lib/cow/gate";
import type { CowOrder } from "@/lib/cow/types";

const ORDER: CowOrder = {
  uid: "0x" + "ab".repeat(56),
  owner: "0x4714ce6d8609f4cf8740f79c72d1947b90d108a8",
  sellToken: "0xdac17f958d2ee523a2206206994597c13d831ec7",
  buyToken: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  sellAmount: "1000",
  buyAmount: "2000",
  kind: "sell",
};

afterEach(() => {
  resetCowGate();
  vi.unstubAllGlobals();
});

describe("order book gate", () => {
  it("serves a clicked order from the settlement that was just indexed", async () => {
    rememberOrders("mainnet", [ORDER]);
    const cached = readCowCache(cowOrderUrl("mainnet", ORDER.uid));
    expect(cached?.status).toBe(200);

    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const order = await fetchOrder("mainnet", ORDER.uid);
    expect(order?.uid).toBe(ORDER.uid);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});