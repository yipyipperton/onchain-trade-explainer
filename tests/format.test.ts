import { describe, expect, it } from "vitest";
import { formatBips, formatPercent, formatRatio, formatUnits, formatValidTo, shortenAddress } from "@/lib/format";

describe("formatUnits", () => {
  it("formats whole token amounts and trims trailing zeros", () => {
    expect(formatUnits(250000000000000000n, 18)).toBe("0.25");
    expect(formatUnits(0n, 6)).toBe("0");
    expect(formatUnits(43000000000n, 6)).toBe("43,000");
  });

  it("keeps full stablecoin precision under the default 8 decimal places", () => {
    expect(formatUnits(372821205n, 6)).toBe("372.821205");
    expect(formatUnits(7108693n, 6)).toBe("7.108693");
    expect(formatUnits(1509502722n, 6)).toBe("1,509.502722");
  });

  it("rounds half up when cutting excess decimals", () => {
    expect(formatUnits(1799649111532960n, 18)).toBe("0.00179965");
    expect(formatUnits(999999n, 6, 2)).toBe("1");
  });
});

describe("formatRatio and formatPercent", () => {
  it("computes the WETH/USDT execution price", () => {
    expect(formatRatio(372821205n, 6, 250000000000000000n, 18)).toBe("1,491.28482");
    expect(formatRatio(365712512n, 6, 250000000000000000n, 18)).toBe("1,462.850048");
  });

  it("returns null when the denominator is zero", () => {
    expect(formatRatio(1n, 18, 0n, 18)).toBeNull();
    expect(formatPercent(1n, 0n)).toBeNull();
  });

  it("rounds percentages half up to two decimals", () => {
    expect(formatPercent(7108693n, 365712512n)).toBe("1.94%");
    expect(formatPercent(12935649n, 1522438371n)).toBe("0.85%");
    expect(formatPercent(1n, 3n)).toBe("33.33%");
    expect(formatPercent(2n, 3n)).toBe("66.67%");
    expect(formatPercent(-1n, 8n)).toBe("-12.50%");
  });
});

describe("other formatters", () => {
  it("formats basis points, expiries, and addresses", () => {
    expect(formatBips(200)).toBe("2%");
    expect(formatBips(70)).toBe("0.7%");
    expect(formatBips(50)).toBe("0.5%");
    expect(formatValidTo(4294967295)).toBeNull();
    expect(formatValidTo(1797620854)).toMatch(/UTC$/);
    expect(shortenAddress("0xba3cb449bd2b4adddbc894d8697f5170800eadec")).toBe("0xba3c…adec");
  });
});
