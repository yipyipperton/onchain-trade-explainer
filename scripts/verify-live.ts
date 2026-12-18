import { EXAMPLES } from "../src/lib/examples";
import { LookupError } from "../src/lib/errors";
import { buildReport } from "../src/lib/report";
import { readErc20Metadata } from "../src/lib/tokens/resolve";

let failed = 0;

function check(condition: unknown, message: string): void {
  if (condition) {
    console.log(`ok  ${message}`);
  } else {
    failed += 1;
    console.error(`FAIL  ${message}`);
  }
}

async function main(): Promise<void> {
  for (const network of ["mainnet", "xdai", "arbitrum_one", "base"]) {
    let status = 0;
    for (let attempt = 0; attempt < 3 && status !== 200; attempt += 1) {
      if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 1200 * attempt));
      const response = await fetch(`https://api.cow.fi/${network}/api/v1/version`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(12_000),
      });
      status = response.status;
    }
    check(status === 200, `${network} order book version endpoint returned ${status}`);
  }

  const sell = await buildReport("mainnet", EXAMPLES[0].query);
  const sellText = JSON.stringify(sell.orders[0]?.explanation);
  check(sell.network === "mainnet" && sell.queryKind === "order", "WETH sell resolves on mainnet as an order");
  check(sell.orders[0]?.status === "fulfilled", "WETH sell is fulfilled");
  check(sell.orders[0]?.sellSymbol === "WETH" && sell.orders[0]?.buySymbol === "USDT", "WETH sell token symbols");
  check(sellText.includes("7.108693") && sellText.includes("1.94%"), "WETH sell surplus matches the live fill");
  check(sell.settlement.txHashes.length > 0, "WETH sell has a settlement hash");
  console.log(`    ${sell.orders[0]?.explanation.headline}`);

  const buy = await buildReport("mainnet", EXAMPLES[1].query);
  const buyText = JSON.stringify(buy.orders[0]?.explanation);
  check(buy.orders[0]?.kind === "buy" && buy.orders[0]?.buySymbol === "WETH", "USDC buy is a WETH buy order");
  check(buyText.includes("1,509.502722") && buyText.includes("0.85%"), "USDC buy surplus matches the live fill");
  console.log(`    ${buy.orders[0]?.explanation.headline}`);

  const stable = await buildReport("mainnet", EXAMPLES[2].query);
  check(stable.orders[0]?.explanation.headline.includes("43,000 USDT"), "43,000 USDT sell headline");
  check(stable.orders[0]?.buySymbol === "USDC", "43,000 USDT order buys USDC");
  console.log(`    ${stable.orders[0]?.explanation.headline}`);

  const batch = await buildReport("auto", EXAMPLES[3].query);
  check(batch.network === "mainnet" && batch.queryKind === "transaction", "auto mode finds the batch on mainnet");
  check(batch.orders.length === 2 && batch.overview !== null, "batch settlement contains 2 orders");
  console.log(`    ${batch.overview?.headline}`);

  const usdt = await readErc20Metadata("mainnet", "0xdac17f958d2ee523a2206206994597c13d831ec7");
  check(usdt.symbol === "USDT" && usdt.decimals === 6, `on-chain USDT metadata via public RPC (${usdt.symbol}/${usdt.decimals})`);

  const missing = `0x${"ab".repeat(56)}`;
  try {
    await buildReport("mainnet", missing);
    check(false, "unknown order UID should 404");
  } catch (error) {
    check(error instanceof LookupError && error.status === 404, "unknown order UID returns a 404 lookup error");
  }

  if (failed > 0) {
    console.error(`\n${failed} live check(s) failed.`);
    process.exit(1);
  }
  console.log("\nLive CoW Protocol checks passed.");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
