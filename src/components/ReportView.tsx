import type { AiResult, Badge, Explanation, Stat, Tone, TradeReport } from "@/lib/types";
import { blockExplorerTxUrl, NETWORKS, type NetworkId } from "@/lib/networks";

const TONE_CLASS: Record<Tone, string> = {
  good: "bg-good-dim text-good",
  neutral: "bg-accent-dim text-accent",
  warn: "bg-warn-dim text-warn",
  bad: "bg-bad-dim text-bad",
};

function BadgeList({ badges }: { badges: Badge[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {badges.map((badge) => (
        <li key={badge.label} className={`rounded-full px-2.5 py-1 text-xs font-medium ${TONE_CLASS[badge.tone]}`}>
          {badge.label}
        </li>
      ))}
    </ul>
  );
}

function StatGrid({ stats }: { stats: Stat[] }) {
  if (!stats.length) return null;
  return (
    <dl className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 md:grid-cols-3">
      {stats.map((stat) => (
        <div key={stat.label} className="min-w-0 rounded-xl border border-line bg-card-2 px-3 py-3">
          <dt className="text-[11px] uppercase tracking-wider text-faint">{stat.label}</dt>
          <dd className={`mt-1 break-words font-mono text-sm font-semibold tabular-nums leading-5 sm:text-base ${stat.tone === "good" ? "text-good" : stat.tone === "bad" ? "text-bad" : "text-ink"}`}>
            {stat.value}
          </dd>
          {stat.hint ? <p className="mt-1 text-xs leading-5 text-faint">{stat.hint}</p> : null}
        </div>
      ))}
    </dl>
  );
}

function ExplanationBody({ explanation }: { explanation: Explanation }) {
  return (
    <div className="space-y-5">
      <div className="space-y-2.5">
        <h3 className="text-xl font-semibold tracking-tight text-ink sm:text-2xl">{explanation.headline}</h3>
        <BadgeList badges={explanation.badges} />
      </div>
      <StatGrid stats={explanation.stats} />
      <p className="text-sm leading-6 text-muted">{explanation.lede}</p>
      {explanation.takeaways.length > 0 ? (
        <ul className="space-y-2 rounded-xl border border-line bg-card-2 px-4 py-3">
          {explanation.takeaways.map((item) => (
            <li key={item} className="flex gap-2 text-sm leading-6 text-ink">
              <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-good" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="space-y-4">
        {explanation.sections.map((section) => (
          <section key={section.id} className="border-t border-line pt-4">
            <h4 className="text-sm font-semibold text-ink">{section.title}</h4>
            <div className="mt-1 space-y-2">
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph} className="text-sm leading-6 text-muted">
                  {paragraph}
                </p>
              ))}
            </div>
            {section.rows && section.rows.length > 0 ? (
              <dl className="mt-3 divide-y divide-line rounded-xl border border-line">
                {section.rows.map((row) => (
                  <div key={`${row.label}-${row.value}`} className="grid gap-1 px-3 py-2 sm:grid-cols-[12rem_1fr] sm:gap-3">
                    <dt className="text-xs uppercase tracking-wider text-faint">{row.label}</dt>
                    <dd className="break-all font-mono text-xs leading-5 text-ink">{row.value}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>
        ))}
      </div>
      {explanation.links.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {explanation.links.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                target="_blank"
                rel="noreferrer"
                className="inline-flex rounded-full border border-line px-3 py-1 text-xs text-accent hover:border-accent"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const EXPLORER_NAMES: Record<NetworkId, string> = {
  mainnet: "Etherscan",
  xdai: "Gnosisscan",
  arbitrum_one: "Arbiscan",
  base: "BaseScan",
};

function SettlementLinks({ network, hashes }: { network: NetworkId; hashes: string[] }) {
  const transactions = [...new Set(hashes.filter((hash) => /^0x[0-9a-f]{64}$/i.test(hash)).map((hash) => hash.toLowerCase()))];
  const explorer = EXPLORER_NAMES[network];

  return (
    <section className="rounded-xl border border-line bg-card px-3 py-3 sm:px-4" aria-labelledby="settlement-title">
      <h3 id="settlement-title" className="trade-section-label">On-chain settlement</h3>
      {transactions.length ? (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {transactions.map((hash) => (
            <li key={hash} className="min-w-0">
              <a
                href={blockExplorerTxUrl(network, hash)}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`View transaction ${hash} on ${explorer} (opens in a new tab)`}
                className="trade-control flex w-full min-w-0 !justify-between !border-accent/30 !text-accent"
              >
                <span className="min-w-0 py-2">
                  <span className="block font-semibold">View on {explorer}</span>
                  <span className="block font-mono text-xs text-muted" title={hash}>{hash.slice(0, 10)}…{hash.slice(-8)}</span>
                </span>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="shrink-0">
                  <path d="M13 5h6v6m0-6-9 9m6-1v6H5V8h6"/>
                </svg>
              </a>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-sm text-muted">No settlement transaction was returned for this order.</p>
      )}
    </section>
  );
}

export function ReportView({
  report,
  aiAvailable,
  aiProvider,
  aiModel,
  ai,
  aiLoading,
  onAi,
}: {
  report: TradeReport;
  aiAvailable: boolean;
  aiProvider: "openai" | "anthropic" | null;
  aiModel: string | null;
  ai: AiResult | null;
  aiLoading: boolean;
  onAi: () => void;
}) {
  const network = NETWORKS[report.network];
  return (
    <div data-testid="report" className="mt-5 space-y-3">
      <h2 className="trade-section-label">Trade report</h2>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
          <span className="h-2 w-2 rounded-full" style={{ background: network.accent }} />
          <span>{report.networkName}</span>
          <span className="text-faint">·</span>
          <span>{report.queryKind === "order" ? "Order UID" : "Settlement hash"}</span>
          <span className="text-faint">·</span>
          <span>{report.orders.length === 1 ? "1 order" : `${report.orders.length} orders`}</span>
        </div>
        <p className="font-mono text-[11px] text-faint">Fetched {report.fetchedAt.replace("T", " ").replace("Z", " UTC")}</p>
      </div>

      <SettlementLinks network={report.network} hashes={report.settlement.txHashes} />

      {report.alsoFoundOn.length > 0 ? (
        <p className="rounded-xl border border-warn/40 bg-warn-dim px-4 py-3 text-sm text-warn">
          The same id also matched {report.alsoFoundOn.join(", ")}. Showing {report.networkName}.
        </p>
      ) : null}

      {report.overview ? (
        <article className="trade-report-card">
          <ExplanationBody explanation={report.overview} />
        </article>
      ) : null}

      {report.orders.map((order, index) => (
        <article key={order.uid} className="trade-report-card">
          {report.orders.length > 1 ? (
            <p className="mb-3 text-xs uppercase tracking-wider text-faint">
              Order {index + 1} of {report.orders.length}
              <span className="ml-2 font-mono normal-case tracking-normal text-muted">
                {order.sellSymbol} → {order.buySymbol}
              </span>
            </p>
          ) : null}
          <ExplanationBody explanation={order.explanation} />
          <details className="mt-5 rounded-xl border border-line bg-card-2">
            <summary className="cursor-pointer px-4 py-3 text-sm text-muted">Raw order book JSON</summary>
            <pre className="max-h-96 overflow-auto px-4 pb-4 font-mono text-[11px] leading-5 text-muted">
              {JSON.stringify({ order: order.raw.order, trades: order.raw.trades }, null, 2)}
            </pre>
          </details>
        </article>
      ))}

      <section className="trade-report-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-faint">Deep dive</h2>
            <p className="mt-1 max-w-xl text-sm leading-6 text-muted">
              {aiAvailable
                ? `The figures above are computed from the order book. ${aiProvider === "anthropic" ? "Anthropic" : "OpenAI"}${aiModel ? ` (${aiModel})` : ""} can write a narrative from those same figures.`
                : "The figures above are computed from the order book. No model key is configured, so the deterministic engine is the whole explanation."}
            </p>
          </div>
          <button
            type="button"
            onClick={onAi}
            disabled={aiLoading}
            className="min-h-11 shrink-0 rounded-xl border border-line px-4 text-sm font-medium text-ink hover:border-accent disabled:opacity-50"
          >
            {aiLoading ? "Writing…" : aiAvailable ? "Write AI deep-dive" : "Check AI mode"}
          </button>
        </div>
        {ai?.text ? <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-ink">{ai.text}</p> : null}
        {ai?.notice ? <p className="mt-3 text-xs leading-5 text-faint">{ai.notice}</p> : null}
      </section>
    </div>
  );
}
