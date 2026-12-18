import { displayAppCode } from "../cow/appdata";
import type { NormalizedOrder } from "../cow/normalize";
import {
  formatBips,
  formatInteger,
  formatPercent,
  formatRatio,
  formatSignedPercent,
  formatTimestamp,
  formatUnits,
  formatValidTo,
  shortenAddress,
} from "../format";
import {
  NATIVE_TOKEN_ADDRESS,
  NETWORKS,
  blockExplorerAddressUrl,
  blockExplorerTokenUrl,
  blockExplorerTxUrl,
  cowExplorerOrderUrl,
  cowExplorerTxUrl,
  type NetworkId,
} from "../networks";
import { STABLE_SYMBOLS } from "../tokens/known";
import type { TokenInfo } from "../tokens/types";
import type { Badge, DetailRow, Explanation, LinkItem, Quality, Section, Stat, Tone } from "../types";
import { computeFillRatio, computeQuoteDelta, computeSurplus } from "./math";

export interface ExplainContext {
  network: NetworkId;
  coSettledOrderCount: number | null;
  auctionId: number | null;
  solverCount: number | null;
  winningSolver: string | null;
  auctionOrderCount: number | null;
}

const GASLESS_SCHEMES = new Set(["eip712", "ethsign", "eip1271", "eip7702"]);

const STATUS_LABEL: Record<string, string> = {
  fulfilled: "Fulfilled",
  open: "Open",
  cancelled: "Cancelled",
  expired: "Expired",
  presignaturePending: "Awaiting pre-signature",
};

function money(amount: bigint, token: TokenInfo): string {
  return `${formatUnits(amount, token.decimals)} ${token.symbol}`;
}

function price(numerator: bigint, numToken: TokenInfo, denominator: bigint, denToken: TokenInfo): string | null {
  const value = formatRatio(numerator, numToken.decimals, denominator, denToken.decimals);
  return value ? `${value} ${numToken.symbol} per ${denToken.symbol}` : null;
}

function abs(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function sameAddress(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b) return false;
  return a.toLowerCase() === b.toLowerCase();
}

function statusLabel(status: string): string {
  return STATUS_LABEL[status] ?? status;
}

function qualityFrom(filled: boolean, surplus: bigint | null): Quality {
  if (!filled || surplus === null) return "unfilled";
  if (surplus > 0n) return "improved";
  if (surplus < 0n) return "worse";
  return "at-limit";
}

function pushLink(links: LinkItem[], label: string, href: string) {
  if (!links.some((link) => link.href === href)) links.push({ label, href });
}

export function explainOrder(order: NormalizedOrder, ctx: ExplainContext): Explanation {
  const filled = order.executedSellAmount > 0n || order.executedBuyAmount > 0n;
  const fill = computeFillRatio(order);
  const fullyFilled = Boolean(fill && fill.filled >= fill.total && fill.total > 0n);
  const surplus = filled ? computeSurplus(order) : null;
  const surplusToken = surplus?.tokenSide === "sell" ? order.sellToken : order.buyToken;
  const quoteDelta =
    filled && order.quote
      ? computeQuoteDelta({
          ...order,
          quoteSellAmount: order.quote.sellAmount,
          quoteBuyAmount: order.quote.buyAmount,
        })
      : null;

  const soldText = money(filled ? order.executedSellAmount : order.sellAmount, order.sellToken);
  const boughtText = money(filled ? order.executedBuyAmount : order.buyAmount, order.buyToken);
  const limitSellText = money(order.sellAmount, order.sellToken);
  const limitBuyText = money(order.buyAmount, order.buyToken);
  const executionPrice =
    filled
      ? order.kind === "sell"
        ? price(order.executedBuyAmount, order.buyToken, order.executedSellAmount, order.sellToken)
        : price(order.executedSellAmount, order.sellToken, order.executedBuyAmount, order.buyToken)
      : null;
  const limitPrice =
    order.kind === "sell"
      ? price(order.buyAmount, order.buyToken, order.sellAmount, order.sellToken)
      : price(order.sellAmount, order.sellToken, order.buyAmount, order.buyToken);

  const surplusAmountText =
    surplus && (surplus.amount !== 0n || surplus.comparable) ? money(abs(surplus.amount), surplusToken) : null;
  const surplusPercent = surplus?.comparable ? formatSignedPercent(surplus.amount, surplus.baseline) : null;
  const quality = qualityFrom(filled, surplus ? surplus.amount : null);

  const fillType = order.partiallyFillable ? "partially fillable" : "fill-or-kill";
  const kindLabel = order.kind === "sell" ? "sell" : "buy";
  const networkName = NETWORKS[ctx.network].name;

  let headline: string;
  if (!filled) {
    headline =
      order.kind === "sell"
        ? `${statusLabel(order.status)} order to sell ${limitSellText}`
        : `${statusLabel(order.status)} order to buy ${limitBuyText}`;
  } else if (order.kind === "sell") {
    headline = `Sold ${soldText} for ${boughtText}`;
  } else {
    headline = `Bought ${boughtText} for ${soldText}`;
  }

  const ledeParts: string[] = [];
  if (!filled) {
    ledeParts.push(
      `This ${fillType} ${kindLabel} order on ${networkName} is ${statusLabel(order.status).toLowerCase()}, so there is no execution price and no surplus yet.`,
    );
    if (limitPrice) {
      ledeParts.push(
        order.kind === "sell"
          ? `The limit is ${limitPrice}. A solver can only fill it at that price or better.`
          : `The limit is ${limitPrice}. A solver can only fill it by charging that price or less.`,
      );
    }
  } else if (order.kind === "sell") {
    ledeParts.push(
      `This ${fillType} sell order on ${networkName} ${statusLabel(order.status).toLowerCase() === "fulfilled" ? "was fulfilled" : `is ${statusLabel(order.status).toLowerCase()}`} in a CoW Protocol batch auction.`,
    );
    ledeParts.push(`The trader sold ${soldText} and received ${boughtText}.`);
    if (surplus && surplus.amount > 0n && surplusAmountText) {
      ledeParts.push(
        `That is ${surplusAmountText} (${surplusPercent ?? "a positive amount"}) more than the limit required.`,
      );
    } else if (surplus && surplus.amount < 0n && surplusAmountText) {
      ledeParts.push(`That is ${surplusAmountText} (${surplusPercent ?? "a negative amount"}) short of the limit.`);
    } else {
      ledeParts.push("The fill landed on the limit price, so there is no extra surplus.");
    }
  } else {
    ledeParts.push(
      `This ${fillType} buy order on ${networkName} ${order.status === "fulfilled" ? "was fulfilled" : `is ${statusLabel(order.status).toLowerCase()}`} in a CoW Protocol batch auction.`,
    );
    ledeParts.push(`The trader received ${boughtText} and paid ${soldText}.`);
    if (surplus && surplus.amount > 0n && surplusAmountText) {
      ledeParts.push(
        `That is ${surplusAmountText} (${surplusPercent ?? "a positive amount"}) less than the limit allowed.`,
      );
    } else if (surplus && surplus.amount < 0n && surplusAmountText) {
      ledeParts.push(`That is ${surplusAmountText} more than the signed limit.`);
    } else {
      ledeParts.push("The fill landed on the limit price, so there is no extra surplus.");
    }
  }
  if (filled && fill && !fullyFilled) {
    const fillPercent = formatPercent(fill.filled, fill.total);
    if (fillPercent) ledeParts.push(`The order is ${fillPercent} filled.`);
  }

  const badges: Badge[] = [
    { label: statusLabel(order.status), tone: order.status === "fulfilled" ? "good" : order.status === "open" ? "warn" : "neutral" },
    { label: order.kind === "sell" ? "Sell order" : "Buy order", tone: "neutral" },
    { label: order.partiallyFillable ? "Partially fillable" : "Fill-or-kill", tone: "neutral" },
  ];
  if (quality === "improved" && surplusPercent) badges.push({ label: `${surplusPercent} vs limit`, tone: "good" });
  else if (quality === "worse") badges.push({ label: "Worse than limit", tone: "bad" });
  else if (quality === "at-limit" && filled) badges.push({ label: "At the limit", tone: "neutral" });
  else badges.push({ label: "Not filled", tone: "warn" });
  if (order.isEthFlow) badges.push({ label: "ETH-flow", tone: "neutral" });
  if (order.isLiquidityOrder) badges.push({ label: "Liquidity order", tone: "warn" });
  if (order.invalidated) badges.push({ label: "Invalidated", tone: "bad" });

  const takeaways: string[] = [];
  if (!filled) {
    takeaways.push("Nothing has executed, so price improvement cannot be measured yet.");
  } else if (surplus && surplus.amount > 0n && surplusAmountText) {
    takeaways.push(`Beat the limit by ${surplusAmountText}${surplusPercent ? ` (${surplusPercent})` : ""}.`);
  } else if (surplus && surplus.amount < 0n && surplusAmountText) {
    takeaways.push(`Filled worse than the limit by ${surplusAmountText}.`);
  } else if (filled) {
    takeaways.push("Filled at the limit. There was no extra surplus.");
  }
  if (quoteDelta && quoteDelta.comparable) {
    const quoteToken = order.kind === "sell" ? order.buyToken : order.sellToken;
    const quotePct = formatPercent(abs(quoteDelta.amount), quoteDelta.baseline);
    if (quoteDelta.amount > 0n) {
      takeaways.push(`Also beat the quoted price by ${money(quoteDelta.amount, quoteToken)}${quotePct ? ` (${quotePct})` : ""}.`);
    } else if (quoteDelta.amount < 0n) {
      takeaways.push(
        `Missed the quoted price by ${money(abs(quoteDelta.amount), quoteToken)}${quotePct ? ` (${quotePct})` : ""}, while still respecting the limit.`,
      );
    }
  }
  if (order.isEthFlow) {
    takeaways.push("The trader sent native ETH into the EthFlow contract. A solver still submitted the settlement, not the trader.");
  } else if (GASLESS_SCHEMES.has(order.signingScheme)) {
    takeaways.push("Signed off-chain, so this swap was not broadcast to the public mempool as the trader's own transaction.");
  }
  if (ctx.coSettledOrderCount !== null) {
    takeaways.push(
      ctx.coSettledOrderCount <= 1
        ? "It was the only user order in its settlement transaction."
        : `Cleared in a batch with ${ctx.coSettledOrderCount - 1} other user ${ctx.coSettledOrderCount - 1 === 1 ? "order" : "orders"}.`,
    );
  }
  if (STABLE_SYMBOLS.has(order.sellToken.symbol) && STABLE_SYMBOLS.has(order.buyToken.symbol) && filled) {
    takeaways.push("Both tokens are stablecoins, so a few basis points is a meaningful price difference.");
  }

  const stats: Stat[] = [];
  if (filled) {
    stats.push(
      { label: "You sold", value: soldText },
      { label: "You received", value: boughtText },
      {
        label: "Execution price",
        value: executionPrice ?? "—",
        hint: order.kind === "sell" ? "Buy token received per sell token. Higher is better." : "Sell token paid per buy token. Lower is better.",
        tone: quality === "improved" ? "good" : quality === "worse" ? "bad" : "neutral",
      },
      {
        label: "Limit price",
        value: limitPrice ?? "—",
        hint: order.kind === "sell" ? "Minimum price the order was willing to accept." : "Maximum price the order was willing to pay.",
      },
      {
        label: "Surplus vs limit",
        value: surplusAmountText
          ? `${surplus && surplus.amount > 0n ? "+" : surplus && surplus.amount < 0n ? "-" : ""}${surplusAmountText}${surplusPercent ? ` (${surplusPercent})` : ""}`
          : "—",
        hint: "Extra value versus the signed limit, on the filled amount.",
        tone: quality === "improved" ? "good" : quality === "worse" ? "bad" : "neutral",
      },
    );
  } else {
    stats.push(
      { label: order.kind === "sell" ? "Sell amount" : "Maximum payment", value: limitSellText },
      { label: order.kind === "sell" ? "Minimum received" : "Buy amount", value: limitBuyText },
      { label: "Execution price", value: "—", hint: "The order has not filled." },
      { label: "Limit price", value: limitPrice ?? "—" },
      { label: "Surplus vs limit", value: "—", hint: "Surplus appears once a solver fills the order." },
    );
  }
  if (order.executedFee > 0n && order.executedFeeToken) {
    stats.push({
      label: "Execution fee",
      value: money(order.executedFee, order.executedFeeToken),
      hint: "Fee reported by the order book, denominated in the fee token.",
    });
  } else if (filled) {
    stats.push({ label: "Execution fee", value: "None reported", hint: "The order's executedFee field is zero." });
  }

  const tradeParagraphs: string[] = [];
  const appCode = displayAppCode(order.app.appCode);
  const intent =
    order.kind === "sell"
      ? `The order sells ${limitSellText} for at least ${limitBuyText}`
      : `The order buys ${limitBuyText} for at most ${limitSellText}`;
  const placement: string[] = [];
  if (order.app.orderClass && order.app.slippageBips !== null) {
    placement.push(
      `placed as a ${order.app.orderClass} order with ${formatBips(order.app.slippageBips)} slippage tolerance`,
    );
  } else if (order.app.orderClass) {
    placement.push(`placed as a ${order.app.orderClass} order`);
  } else if (order.app.slippageBips !== null) {
    placement.push(`signed with ${formatBips(order.app.slippageBips)} slippage tolerance`);
  }
  if (appCode) placement.push(`submitted via ${appCode}`);
  tradeParagraphs.push(`${intent}.${placement.length ? ` It was ${placement.join(", ")}.` : ""}`);
  if (order.app.orderClass === "market") {
    tradeParagraphs.push(
      "On CoW a market order is still a limit order. The limit is the quote moved by the slippage tolerance, and a solver is not allowed to fill past it. Anything better than the limit is surplus.",
    );
  }
  if (order.protocolClass && order.app.orderClass && order.protocolClass !== order.app.orderClass) {
    tradeParagraphs.push(`The protocol class on the order is "${order.protocolClass}".`);
  }
  if (!sameAddress(order.receiver, order.owner) && order.receiver) {
    tradeParagraphs.push(
      `The order owner is ${shortenAddress(order.owner)}. The buy token is paid to ${shortenAddress(order.receiver)}, a different address.`,
    );
  } else {
    tradeParagraphs.push(`The order owner is ${shortenAddress(order.owner)}.`);
  }
  if (order.isLiquidityOrder) {
    tradeParagraphs.push("This is a solver liquidity order used to source inventory, not a retail user swap.");
  }
  const created = formatTimestamp(order.creationDate);
  const valid = formatValidTo(order.validTo);
  if (created || valid) {
    tradeParagraphs.push(
      [created ? `Created ${created}` : null, valid ? `valid until ${valid}` : created ? "with no expiry set" : null]
        .filter(Boolean)
        .join(", ") + ".",
    );
  }
  if (order.app.hooks.length > 0) {
    const ids = [...new Set(order.app.hooks.map((hook) => hook.dappId).filter((id): id is string => Boolean(id)))];
    tradeParagraphs.push(
      `The order attached ${order.app.hooks.length} settlement ${order.app.hooks.length === 1 ? "hook" : "hooks"}${ids.length ? ` (${ids.join(", ")})` : ""}. Hooks run extra calls inside the same settlement, so they either all land or the batch reverts.`,
    );
  }

  const priceParagraphs: string[] = [];
  if (!filled) {
    priceParagraphs.push("There is no execution price until a solver includes the order in a winning settlement.");
    if (limitPrice) priceParagraphs.push(`The standing limit is ${limitPrice}.`);
  } else if (executionPrice && limitPrice) {
    priceParagraphs.push(
      order.kind === "sell"
        ? `Execution was ${executionPrice}. The limit was ${limitPrice}. On a sell order a higher execution price is better: it means more ${order.buyToken.symbol} per ${order.sellToken.symbol}.`
        : `Execution was ${executionPrice}. The limit was ${limitPrice}. On a buy order a lower execution price is better: it means less ${order.sellToken.symbol} paid per ${order.buyToken.symbol}.`,
    );
    if (surplus && surplusAmountText) {
      priceParagraphs.push(
        surplus.amount > 0n
          ? `Surplus is ${surplusAmountText}${surplusPercent ? ` (${surplusPercent})` : ""}. It is measured on the filled size only, using integer division the same way the settlement contract does.`
          : surplus.amount < 0n
            ? `The fill is ${surplusAmountText} worse than the limit. That is rare: solvers are not supposed to clear past the signed price, so a negative figure is usually a rounding edge or a fee-token quirk worth inspecting in the raw trade.`
            : "Surplus versus the limit is zero.",
      );
    }
  }
  if (quoteDelta && order.quote) {
    const quotePrice =
      order.kind === "sell"
        ? price(order.quote.buyAmount, order.buyToken, order.quote.sellAmount, order.sellToken)
        : price(order.quote.sellAmount, order.sellToken, order.quote.buyAmount, order.buyToken);
    const quoteToken = order.kind === "sell" ? order.buyToken : order.sellToken;
    const moved = money(abs(quoteDelta.amount), quoteToken);
    const movedPct = quoteDelta.comparable ? formatPercent(abs(quoteDelta.amount), quoteDelta.baseline) : null;
    if (quoteDelta.amount < 0n) {
      priceParagraphs.push(
        `The quote stored with the order was ${quotePrice ?? "available"}. The batch cleared ${moved}${movedPct ? ` (${movedPct})` : ""} worse than that quote, and the difference is not the same thing as surplus. Surplus is measured against the limit, which already includes slippage.`,
      );
    } else if (quoteDelta.amount > 0n) {
      priceParagraphs.push(
        `The quote stored with the order was ${quotePrice ?? "available"}. The batch improved on it by ${moved}${movedPct ? ` (${movedPct})` : ""}.`,
      );
    } else {
      priceParagraphs.push("The fill matched the quoted price.");
    }
    if (order.quote.feeAmount > 0n) {
      priceParagraphs.push(
        `The quote's fee estimate was ${money(order.quote.feeAmount, order.sellToken)}. That estimate is the solver's gas forecast at quoting time, not necessarily the fee that was charged.`,
      );
    }
  }
  if (STABLE_SYMBOLS.has(order.sellToken.symbol) && STABLE_SYMBOLS.has(order.buyToken.symbol) && filled) {
    priceParagraphs.push(
      `${order.sellToken.symbol} and ${order.buyToken.symbol} are both stablecoins. A surplus of a few basis points is the execution-quality signal; do not expect a large percentage move.`,
    );
  }

  const feeParagraphs: string[] = [];
  if (GASLESS_SCHEMES.has(order.signingScheme) && !order.isEthFlow) {
    feeParagraphs.push(
      `The order was authorized with ${signingName(order.signingScheme)}. The trader did not submit the settlement, so they paid no gas for the swap itself. A solver posted the batch and is compensated inside it.`,
    );
  } else if (order.isEthFlow) {
    feeParagraphs.push(
      "This is an ETH-flow order. The trader's on-chain step was sending native ETH to the EthFlow contract, which wraps it and owns the order. The swap itself was settled by a solver. " +
        (order.ethFlowRefunded
          ? "The ETH-flow refund is marked as paid."
          : "No ETH-flow refund is recorded."),
    );
  } else if (order.signingScheme === "presign") {
    feeParagraphs.push(
      "This order uses the pre-sign scheme: the owner approved it in an on-chain transaction before it could be filled. The settlement transaction was still submitted by a solver.",
    );
  } else {
    feeParagraphs.push(`Signing scheme: ${order.signingScheme}.`);
  }
  if (order.executedFee > 0n && order.executedFeeToken) {
    feeParagraphs.push(
      `The order book reports an execution fee of ${money(order.executedFee, order.executedFeeToken)}. This is the fee attached to the fill in the fee token, covering solver gas and protocol charges, and it is not a separate transaction the trader sent.`,
    );
  } else if (filled) {
    feeParagraphs.push("The order's executedFee field is zero.");
  }
  if (order.feeAmount > 0n) {
    feeParagraphs.push(
      `The signed legacy feeAmount is ${money(order.feeAmount, order.sellToken)}. Current CoW orders usually leave this at zero and charge fees as protocol fees on the fill instead.`,
    );
  }
  const charged = order.protocolFees.filter((fee) => fee.amount > 0n);
  if (charged.length > 0) {
    feeParagraphs.push(
      "Protocol fees reported on the trade, in addition to the amounts above. These are taken inside the settlement. The executed buy and sell amounts on the order are the amounts the API reports as filled.",
    );
  } else if (filled) {
    feeParagraphs.push("No non-zero protocol fee was itemized on the trade.");
  }
  if (order.app.partnerFeeBps !== null) {
    feeParagraphs.push(
      `App data declares a partner fee of ${formatBips(order.app.partnerFeeBps)}${order.app.partnerFeeRecipient ? ` paid to ${shortenAddress(order.app.partnerFeeRecipient)}` : ""}. A volume fee with the same rate in the trade list is that partner fee being charged.`,
    );
  }
  const zeroImprovement = order.protocolFees.find((fee) => fee.amount === 0n && fee.label.startsWith("Price-improvement"));
  if (zeroImprovement) {
    feeParagraphs.push(
      "A price-improvement fee was configured and charged at zero. That fee only takes a cut of surplus above the quote, so a zero charge means the fill did not beat the quote.",
    );
  }

  const feeRows: DetailRow[] = charged.map((fee) => ({
    label: fee.label,
    value: money(fee.amount, fee.token),
  }));

  const mevParagraphs: string[] = [];
  mevParagraphs.push(
    "CoW Protocol settles orders in a batch auction. Solvers compete off the public mempool to clear every order in the batch at uniform prices, and only the winning solution is submitted. A standalone AMM swap the trader broadcasts can be sandwiched. A signed CoW intent cannot, because the trader never broadcasts the swap.",
  );
  if (ctx.solverCount && ctx.winningSolver) {
    mevParagraphs.push(
      `Auction ${ctx.auctionId !== null ? `#${ctx.auctionId}` : "for this settlement"} drew ${ctx.solverCount} solver ${ctx.solverCount === 1 ? "proposal" : "proposals"}. The winning solver was ${shortenAddress(ctx.winningSolver)}.`,
    );
  } else if (filled) {
    mevParagraphs.push("The solver competition for this settlement was not available from the order book API.");
  }
  if (ctx.coSettledOrderCount !== null) {
    mevParagraphs.push(
      ctx.coSettledOrderCount <= 1
        ? "This order was the only user order in the settlement transaction. Coincidence of wants can still happen inside a solver's route even when a single user order is settled."
        : `The settlement transaction included ${ctx.coSettledOrderCount} user orders. Batching them lets solvers match overlapping intent before they reach an external liquidity source.`,
    );
  }
  if (ctx.auctionOrderCount && ctx.coSettledOrderCount && ctx.auctionOrderCount > ctx.coSettledOrderCount) {
    mevParagraphs.push(
      `The auction that produced this transaction considered ${ctx.auctionOrderCount} orders. A single auction can be settled across more than one transaction.`,
    );
  }
  const primaryFill = order.fills.find((fillRow) => fillRow.txHash) ?? null;
  if (order.fills.filter((fillRow) => fillRow.txHash).length > 1) {
    mevParagraphs.push(
      `The order filled across ${order.fills.length} trades. Partial fills can land in different batches; each one is its own settlement.`,
    );
  }

  const mevRows: DetailRow[] = [];
  if (primaryFill?.txHash) mevRows.push({ label: "Settlement tx", value: primaryFill.txHash });
  if (primaryFill?.blockNumber) mevRows.push({ label: "Block", value: formatInteger(primaryFill.blockNumber) });
  if (ctx.auctionId !== null) mevRows.push({ label: "Auction", value: `#${ctx.auctionId}` });
  if (ctx.solverCount !== null) mevRows.push({ label: "Solver proposals", value: formatInteger(ctx.solverCount) });
  if (ctx.winningSolver) mevRows.push({ label: "Winning solver", value: ctx.winningSolver });
  if (ctx.coSettledOrderCount !== null) mevRows.push({ label: "Orders in this tx", value: formatInteger(ctx.coSettledOrderCount) });

  const sections: Section[] = [
    { id: "trade", title: "What was traded", paragraphs: tradeParagraphs },
    { id: "price", title: "Execution versus the limit", paragraphs: priceParagraphs },
    { id: "fees", title: "Fees and gas", paragraphs: feeParagraphs, rows: feeRows.length ? feeRows : undefined },
    { id: "mev", title: "Batch auction and MEV", paragraphs: mevParagraphs, rows: mevRows.length ? mevRows : undefined },
  ];

  const uncertain = [order.sellToken, order.buyToken, order.executedFeeToken]
    .filter((token): token is TokenInfo => Boolean(token?.uncertain));
  if (uncertain.length > 0) {
    sections.push({
      id: "tokens",
      title: "Token metadata",
      paragraphs: [
        `Decimals could not be verified for ${uncertain.map((token) => token.symbol).join(", ")}. Amounts for those tokens assume 18 decimals and are marked so they are not mistaken for a confirmed figure. Raw integer amounts are in the JSON inspector.`,
      ],
    });
  }

  const links: LinkItem[] = [];
  pushLink(links, "CoW Explorer", cowExplorerOrderUrl(ctx.network, order.uid));
  if (primaryFill?.txHash) {
    pushLink(links, "CoW settlement", cowExplorerTxUrl(ctx.network, primaryFill.txHash));
    pushLink(links, "Block explorer", blockExplorerTxUrl(ctx.network, primaryFill.txHash));
  }
  pushLink(links, "Owner", blockExplorerAddressUrl(ctx.network, order.owner));
  if (order.sellToken.address !== NATIVE_TOKEN_ADDRESS) {
    pushLink(links, order.sellToken.symbol, blockExplorerTokenUrl(ctx.network, order.sellToken.address));
  }
  if (order.buyToken.address !== NATIVE_TOKEN_ADDRESS) {
    pushLink(links, order.buyToken.symbol, blockExplorerTokenUrl(ctx.network, order.buyToken.address));
  }

  return {
    headline,
    lede: ledeParts.join(" "),
    quality,
    badges,
    takeaways: takeaways.slice(0, 5),
    stats,
    sections,
    links,
  };
}

function signingName(scheme: string): string {
  switch (scheme) {
    case "eip712":
      return "an EIP-712 signature";
    case "ethsign":
      return "an eth_sign signature";
    case "eip1271":
      return "an EIP-1271 contract signature";
    case "eip7702":
      return "an EIP-7702 delegated signature";
    default:
      return scheme;
  }
}

export function explainBatch(orders: NormalizedOrder[], ctx: ExplainContext, txHash: string | null): Explanation | null {
  if (orders.length < 2) return null;
  const networkName = NETWORKS[ctx.network].name;
  const qualities = orders.map((order) => explainOrder(order, ctx).quality);
  const quality: Quality = qualities.every((item) => item === "unfilled")
    ? "unfilled"
    : qualities.some((item) => item === "worse")
      ? "worse"
      : qualities.some((item) => item === "improved")
        ? "improved"
        : "at-limit";

  const headline = `${orders.length} orders settled in one batch`;
  const lede = txHash
    ? `Settlement ${shortenAddress(txHash, 8, 6)} on ${networkName} cleared ${orders.length} CoW Protocol orders in a single transaction. Solvers compete to settle the whole batch, which is why none of these swaps had to be broadcast by the trader.`
    : `These ${orders.length} CoW Protocol orders on ${networkName} were returned together. Solvers settle them as one batch rather than as individual public swaps.`;

  const stats: Stat[] = [
    { label: "User orders", value: formatInteger(orders.length) },
    { label: "Auction", value: ctx.auctionId !== null ? `#${ctx.auctionId}` : "—" },
    { label: "Solver proposals", value: ctx.solverCount !== null ? formatInteger(ctx.solverCount) : "—" },
    { label: "Winning solver", value: ctx.winningSolver ? shortenAddress(ctx.winningSolver) : "—" },
  ];

  const rows: DetailRow[] = orders.map((order, index) => ({
    label: `Order ${index + 1}`,
    value: `${money(order.executedSellAmount || order.sellAmount, order.sellToken)} → ${money(order.executedBuyAmount || order.buyAmount, order.buyToken)}`,
  }));

  const sections: Section[] = [
    {
      id: "batch",
      title: "What cleared together",
      paragraphs: [
        "Looking the trade up by settlement hash shows every user order the solver included. That is the batch. Coincidence of wants — one trader selling what another is buying — can be matched inside it before any external liquidity is used.",
        ctx.auctionOrderCount
          ? `The parent auction contained ${ctx.auctionOrderCount} orders and produced this settlement${ctx.solverCount ? ` from ${ctx.solverCount} competing solutions` : ""}.`
          : "Open each order below for its own limit, surplus, and fees.",
      ],
      rows,
    },
    {
      id: "mev",
      title: "Why the batch matters",
      paragraphs: [
        "Each order is an off-chain signed intent with a limit price. The solver's transaction is the only one that hits the chain. There is no user swap sitting in the public mempool for a searcher to sandwich, and every order in the batch shares the same clearing.",
      ],
    },
  ];

  const links: LinkItem[] = [];
  if (txHash) {
    links.push({ label: "CoW settlement", href: cowExplorerTxUrl(ctx.network, txHash) });
    links.push({ label: "Block explorer", href: blockExplorerTxUrl(ctx.network, txHash) });
  }

  return {
    headline,
    lede,
    quality,
    badges: [
      { label: `${orders.length} orders`, tone: "neutral" },
      { label: "Batch auction", tone: "good" },
      { label: networkName, tone: "neutral" },
    ],
    takeaways: [
      `${orders.length} user orders shared this settlement.`,
      ctx.solverCount
        ? `${ctx.solverCount} solvers bid. One winner submitted the transaction.`
        : "Solver competition data was not attached to this settlement.",
      "Each order's surplus below is measured against its own limit, not against the other orders.",
    ],
    stats,
    sections,
    links,
  };
}

export function surplusTone(quality: Quality): Tone {
  if (quality === "improved") return "good";
  if (quality === "worse") return "bad";
  if (quality === "unfilled") return "warn";
  return "neutral";
}
