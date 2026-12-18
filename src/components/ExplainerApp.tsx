"use client";

import { useEffect, useRef, useState } from "react";
import { LiveFeed } from "@/components/LiveFeed";
import { ReportView } from "@/components/ReportView";
import { detectQuery } from "@/lib/detect";
import { EXAMPLES } from "@/lib/examples";
import { NETWORK_LIST, type NetworkChoice } from "@/lib/networks";
import type { AiResult, TradeReport } from "@/lib/types";

const FEATURES = [
  {
    title: "Limit vs execution",
    body: "See the price the trader signed, the price the batch actually cleared, and the surplus in token units and percent.",
  },
  {
    title: "Fees, without the wei",
    body: "Protocol fees, partner fees, and the gasless signature are spelled out. Amounts are formatted from token decimals.",
  },
  {
    title: "Batch auction context",
    body: "A settlement hash shows every order that cleared together, plus the solver auction when CoW published one.",
  },
];

export function ExplainerApp({
  initialQuery,
  initialNetwork,
  initialReport,
  initialError,
  aiAvailable,
  aiProvider,
  aiModel,
}: {
  initialQuery: string;
  initialNetwork: NetworkChoice;
  initialReport: TradeReport | null;
  initialError: string | null;
  aiAvailable: boolean;
  aiProvider: "openai" | "anthropic" | null;
  aiModel: string | null;
}) {
  const [network, setNetwork] = useState<NetworkChoice>(initialNetwork);
  const [query, setQuery] = useState(initialQuery);
  const [report, setReport] = useState<TradeReport | null>(initialReport);
  const [error, setError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(false);
  const [ai, setAi] = useState<AiResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const scrollPending = useRef(false);

  useEffect(() => {
    if (!scrollPending.current || !report) return;
    scrollPending.current = false;
    const result = document.getElementById("explanation");
    result?.focus({ preventScroll: true });
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    result?.scrollIntoView({ behavior: motion ? "instant" : "smooth", block: "start" });
  }, [report]);

  async function load(nextQuery: string, nextNetwork: NetworkChoice) {
    const detection = detectQuery(nextQuery);
    if (detection.kind === "invalid" || detection.kind === "address") {
      setError(detection.message);
      setReport(null);
      setAi(null);
      return;
    }
    setLoading(true);
    setError(null);
    setAi(null);
    try {
      const params = new URLSearchParams({ network: nextNetwork, q: nextQuery.trim() });
      const response = await fetch(`/api/trade?${params.toString()}`);
      const body = (await response.json()) as TradeReport & { error?: string };
      if (!response.ok) throw new Error(body.error || `Lookup failed (${response.status}).`);
      setReport(body);
      setSearchExpanded(false);
      setNetwork(body.network);
      setQuery(body.query);
      const share = `/?network=${body.network}&q=${body.query}`;
      window.history.replaceState(null, "", share);
    } catch (caught) {
      setReport(null);
      setError(caught instanceof Error ? caught.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function onAi() {
    if (!report) return;
    setAiLoading(true);
    try {
      const response = await fetch("/api/explain", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ network: report.network, q: report.query }),
      });
      const body = (await response.json()) as AiResult & { error?: string };
      if (!response.ok) throw new Error(body.error || "The AI deep-dive failed.");
      setAi(body);
    } catch (caught) {
      setAi({
        mode: "deterministic",
        aiAvailable,
        provider: aiProvider,
        model: aiModel,
        text: null,
        notice: caught instanceof Error ? caught.message : "The AI deep-dive failed.",
      });
    } finally {
      setAiLoading(false);
    }
  }

  async function copyLink() {
    const share = report ? `${window.location.origin}/?network=${report.network}&q=${report.query}` : window.location.href;
    try {
      await navigator.clipboard.writeText(share);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="trade-shell">
      <a className="trade-skip" href="#trade-lookup">Skip to trade lookup</a>
      <header className="trade-header">
        <div className="trade-brand">
          <span className="trade-brand-mark" aria-hidden="true">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
              <path d="M12 2.5 21.5 12 12 21.5 2.5 12 12 2.5Z" stroke="currentColor" strokeWidth="1.4"/>
              <path d="M6.5 12h11m-4-4 4 4-4 4" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </span>
          <span>On-Chain <span className="trade-brand-sub">Trade Explainer</span></span>
        </div>
        <button type="button" onClick={() => void copyLink()} className="trade-control" aria-live="polite">
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <path d="M10 13.5a4 4 0 0 0 5.7 0l4-4a4 4 0 0 0-5.7-5.7l-2.2 2.2M14 10.5a4 4 0 0 0-5.7 0l-4 4A4 4 0 0 0 10 20.2l2.2-2.2"/>
          </svg>
          {copied ? "Link copied" : "Copy link"}
        </button>
      </header>

      <main className="trade-main min-w-0 flex-1 pb-12" data-has-report={Boolean(report)}>
        <section className="trade-hero" aria-labelledby="hero-title" data-compact={Boolean(report)}>
          <div className="trade-hero-copy">
            <p className="trade-eyebrow"><span aria-hidden="true"/> CoW Protocol trade explorer</p>
            <h1 id="hero-title">See what your<br className="trade-desktop-break"/> <em>swap really did.</em></h1>
            <p className="trade-intro">Paste a CoW order UID or settlement hash to see what traded, how it filled against the limit, and what fees you paid.</p>
          </div>
          {!report ? (
            <div className="trade-diagram" aria-hidden="true">
              <svg viewBox="0 0 420 216" fill="none">
                <defs>
                  <pattern id="trade-grid" width="21" height="21" patternUnits="userSpaceOnUse"><path d="M21 0H0v21" stroke="#2d413b" strokeOpacity=".62"/></pattern>
                  <radialGradient id="trade-node-glow"><stop stopColor="#aaffc9" stopOpacity=".19"/><stop offset="1" stopColor="#aaffc9" stopOpacity="0"/></radialGradient>
                </defs>
                <path d="M0 0h420v216H0z" fill="url(#trade-grid)"/>
                <circle cx="210" cy="108" r="97" fill="url(#trade-node-glow)"/>
                <g stroke="#536e63" strokeDasharray="3 5"><circle cx="210" cy="108" r="57"/><circle cx="210" cy="108" r="77"/></g>
                <path d="M46 61h56l35 47h147l35 47h55M46 155h56l35-47m147 0 35-47h55" stroke="#53776a" strokeWidth="1.5"/>
                <path d="M46 108h328" stroke="#b9f8d2" strokeWidth="1.5"/>
                <path d="m210 68 40 40-40 40-40-40 40-40Z" fill="#152e24" stroke="#b9f8d2" strokeWidth="1.8"/>
                <path d="M192 108h36m-8-8 8 8-8 8" stroke="#b9f8d2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                <g fill="#14251f" stroke="#74a690"><circle cx="46" cy="61" r="5"/><circle cx="46" cy="155" r="5"/><circle cx="374" cy="61" r="5"/><circle cx="374" cy="155" r="5"/></g>
                <circle cx="46" cy="108" r="5" fill="#b9f8d2"/><circle cx="374" cy="108" r="5" fill="#b9f8d2"/>
                <g fill="#aac0b5" fontSize="10" fontFamily="monospace" letterSpacing="2"><text x="26" y="25">01 / ORDER</text><text x="255" y="198">02 / SETTLEMENT</text></g>
              </svg>
            </div>
          ) : null}
        </section>

        <div id="trade-lookup" className="trade-lookup" tabIndex={-1}>
          {report ? (
            <button
              className="trade-control trade-lookup-toggle"
              type="button"
              aria-expanded={searchExpanded}
              aria-controls="trade-search"
              onClick={() => setSearchExpanded((expanded) => !expanded)}
            >
              <span>{searchExpanded ? "Hide search" : "Look up another trade"}</span>
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
                <path d={searchExpanded ? "M5 12h14" : "M5 12h14m-7-7v14"} />
              </svg>
            </button>
          ) : null}
          <form
            id="trade-search" className="trade-search" data-mobile-collapsed={Boolean(report) && !searchExpanded} aria-label="Trade lookup" aria-busy={loading}
            onSubmit={(event) => {
              event.preventDefault();
              scrollPending.current = true;
              void load(query, network);
            }}
          >
            <div className="trade-fields">
              <label className="trade-field">
                <span id="trade-network-label">Network</span>
                <select
                  aria-labelledby="trade-network-label"
                  value={network}
                  onChange={(event) => setNetwork(event.target.value as NetworkChoice)}
                  className="trade-input"
                >
                  <option value="auto">All networks</option>
                  {NETWORK_LIST.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="trade-field">
                <span>Order UID or settlement hash</span>
                <input
                  data-testid="search-input"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Paste UID or hash"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? "trade-error" : undefined}
                  spellCheck={false}
                  autoCapitalize="off"
                  autoCorrect="off"
                  className="trade-input font-mono"
                />
              </label>
              <button
                data-testid="explain-button"
                type="submit"
                disabled={loading}
                className="trade-submit"
              >
                {loading ? "Looking up…" : <><span>Explain trade</span><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></>}
              </button>
            </div>
          </form>
        </div>

        <div aria-live="polite">
          {error ? (
            <p id="trade-error" role="alert" className="mt-4 rounded-xl border border-bad/40 bg-bad-dim px-4 py-3 text-sm text-bad">
              {error}
            </p>
          ) : null}
          {loading ? <p role="status" className="trade-loading"><span aria-hidden="true" />Fetching the order book…</p> : null}
        </div>

        {report ? (
          <div id="explanation" className="trade-result" tabIndex={-1} aria-label="Trade explanation">
            {/* Use document navigation so the report's local state resets on home. */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className="trade-control mb-3" href="/">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 12H5m6-6-6 6 6 6" />
              </svg>
              Back to home
            </a>
            <ReportView
              report={report}
              aiAvailable={aiAvailable}
              aiProvider={aiProvider}
              aiModel={aiModel}
              ai={ai}
              aiLoading={aiLoading}
              onAi={() => void onAi()}
            />
          </div>
        ) : null}

        <section className="trade-examples" aria-label="Example trades">
          <p className="trade-section-label">Try a real example</p>
          <div className="trade-example-grid">
            {EXAMPLES.map((example, index) => (
              <button
                key={example.id}
                type="button"
                onClick={() => {
                  scrollPending.current = true;
                  setQuery(example.query);
                  setNetwork(example.network);
                  void load(example.query, example.network);
                }}
                disabled={loading}
                className="trade-example"
              >
                <span className="trade-example-index" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
                <span className="trade-example-title">{example.title}</span>
                <span className="trade-example-detail">{example.detail}</span>
              </button>
            ))}
          </div>
        </section>

        <LiveFeed
          network={network}
          activeQuery={query}
          onSelect={(nextQuery, nextNetwork) => {
            scrollPending.current = true;
            setQuery(nextQuery);
            setNetwork(nextNetwork);
            void load(nextQuery, nextNetwork);
          }}
        />

        {!report ? (
          <section aria-label="What the report shows" className="trade-features">
            {FEATURES.map((feature, index) => (
              <article key={feature.title} className="trade-feature">
                <p className="trade-section-label" aria-hidden="true">0{index + 1}</p>
                <h2 className="text-sm font-semibold text-ink">{feature.title}</h2>
                <p className="mt-2 text-sm leading-6 text-muted">{feature.body}</p>
              </article>
            ))}
          </section>
        ) : null}
      </main>

      <footer className="flex flex-col gap-2 border-t border-line py-6 text-xs text-faint sm:flex-row sm:items-center sm:justify-between">
        <p>Figures come from the public CoW Protocol order book. Not financial advice.</p>
        <p className="flex gap-3">
          <a className="hover:text-ink" href="https://docs.cow.fi" target="_blank" rel="noreferrer">
            CoW docs
          </a>
          <a className="hover:text-ink" href="https://api.cow.fi" target="_blank" rel="noreferrer">
            Order book API
          </a>
          <a
            className="hover:text-ink"
            href="https://github.com/yipyipperton/onchain-trade-explainer"
            target="_blank"
            rel="noreferrer"
          >
            Source
          </a>
        </p>
      </footer>
    </div>
  );
}
