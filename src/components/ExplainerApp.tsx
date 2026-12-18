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
  const [ai, setAi] = useState<AiResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const scrollPending = useRef(false);

  useEffect(() => {
    if (!scrollPending.current || !report) return;
    scrollPending.current = false;
    document.getElementById("explanation")?.scrollIntoView({ behavior: "smooth", block: "start" });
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
    <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4">
      <header className="flex items-center justify-between gap-4 py-5">
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-xl border border-line bg-card">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden>
              <path d="M3 13.5 9 3l6 10.5" fill="none" stroke="#9db6ff" strokeWidth="1.6" />
              <path d="M5.2 10.2h7.6" stroke="#3ddc97" strokeWidth="1.6" />
            </svg>
          </span>
          <div>
            <p className="text-sm font-semibold tracking-tight">On-Chain Trade Explainer</p>
            <p className="text-xs text-faint">CoW Protocol · Ethereum, Gnosis, Arbitrum, Base</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void copyLink()}
          className="rounded-full border border-line px-3 py-1.5 text-xs text-muted hover:border-accent hover:text-ink"
        >
          {copied ? "Link copied" : "Copy link"}
        </button>
      </header>

      <main className="flex-1 pb-16">
        <section className="pb-2">
          <h1 className="max-w-3xl text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Any CoW order, explained in plain English.
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-muted sm:text-base">
            Paste an order UID or a settlement transaction hash. The page reads the public order book and tells you
            what was swapped, how the execution compared with the limit, what the fees were, and how the batch auction
            kept the trade out of the public mempool.
          </p>
        </section>

        <form
          className="mt-6 rounded-2xl border border-line bg-card p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void load(query, network);
          }}
        >
          <div className="flex flex-col gap-2 sm:flex-row">
            <label className="sm:w-44">
              <span className="sr-only">Network</span>
              <select
                value={network}
                onChange={(event) => setNetwork(event.target.value as NetworkChoice)}
                className="h-12 w-full rounded-xl border border-line bg-card-2 px-3 text-sm text-ink outline-none focus-visible:outline-2 focus-visible:outline-accent"
              >
                <option value="auto">All networks</option>
                {NETWORK_LIST.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="min-w-0 flex-1">
              <span className="sr-only">Order UID or settlement transaction hash</span>
              <input
                data-testid="search-input"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="0x order UID (112 hex) or settlement tx (64 hex)"
                spellCheck={false}
                autoCapitalize="off"
                autoCorrect="off"
                className="h-12 w-full rounded-xl border border-line bg-card-2 px-3 font-mono text-sm text-ink outline-none placeholder:text-faint focus-visible:outline-2 focus-visible:outline-accent"
              />
            </label>
            <button
              data-testid="explain-button"
              type="submit"
              disabled={loading}
              className="h-12 rounded-xl bg-ink px-5 text-sm font-semibold text-bg disabled:opacity-60"
            >
              {loading ? "Looking up…" : "Explain"}
            </button>
          </div>
        </form>

        <div className="mt-3 flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example.id}
              type="button"
              onClick={() => {
                setQuery(example.query);
                setNetwork(example.network);
                void load(example.query, example.network);
              }}
              className="rounded-full border border-line bg-card px-3 py-2 text-left hover:border-accent"
            >
              <span className="block text-xs font-medium text-ink">{example.title}</span>
              <span className="block text-[11px] text-faint">{example.detail}</span>
            </button>
          ))}
        </div>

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

        <div aria-live="polite">
          {error ? (
            <p role="alert" className="mt-4 rounded-xl border border-bad/40 bg-bad-dim px-4 py-3 text-sm text-bad">
              {error}
            </p>
          ) : null}
          {loading ? <p className="mt-4 text-sm text-muted">Fetching the order book…</p> : null}
        </div>

        {report ? (
          <div id="explanation">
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
        ) : (
          <section className="mt-10 grid gap-3 sm:grid-cols-3">
            {FEATURES.map((feature) => (
              <article key={feature.title} className="rounded-2xl border border-line bg-card p-4">
                <h2 className="text-sm font-semibold text-ink">{feature.title}</h2>
                <p className="mt-2 text-sm leading-6 text-muted">{feature.body}</p>
              </article>
            ))}
          </section>
        )}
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
