"use client";

import { useEffect, useRef, useState } from "react";
import { formatTimeAgo, formatTimestamp, shortenAddress } from "@/lib/format";
import type { LiveTrade, LiveTradesResponse } from "@/lib/live/types";
import { NETWORKS, type NetworkChoice, type NetworkId } from "@/lib/networks";

const AUTO_REFRESH_MS = 30_000;
const CLOCK_MS = 10_000;

function feedNetwork(network: NetworkChoice): NetworkId {
  return network === "auto" ? "mainnet" : network;
}

function surplusClass(value: string | null): string {
  if (!value) return "text-faint";
  if (value.startsWith("+")) return "text-good";
  if (value.startsWith("-")) return "text-bad";
  return "text-muted";
}

export function LiveFeed({
  network,
  activeQuery,
  onSelect,
}: {
  network: NetworkChoice;
  activeQuery: string;
  onSelect: (query: string, network: NetworkId) => void;
}) {
  const selected = feedNetwork(network);
  const [trades, setTrades] = useState<LiveTrade[]>([]);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"loading" | "refreshing" | "ready">("loading");
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [now, setNow] = useState(() => Date.now());
  const [refreshKey, setRefreshKey] = useState(0);
  const bypassNext = useRef(false);
  const seenNetwork = useRef<NetworkId | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      setRefreshKey((key) => key + 1);
    }, AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [autoRefresh]);

  useEffect(() => {
    const controller = new AbortController();
    const changed = seenNetwork.current !== selected;
    seenNetwork.current = selected;
    const bypass = bypassNext.current;
    bypassNext.current = false;
    if (changed) {
      setTrades([]);
      setFetchedAt(null);
      setNotice(null);
      setError(null);
      setPhase("loading");
    } else {
      setPhase("refreshing");
    }

    const params = new URLSearchParams({ network: selected, limit: "12" });
    if (bypass) params.set("refresh", "1");

    void (async () => {
      try {
        const response = await fetch(`/api/live-trades?${params.toString()}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const body = (await response.json()) as LiveTradesResponse & { error?: string };
        if (!response.ok) throw new Error(body.error || `Could not load live trades (${response.status}).`);
        if (controller.signal.aborted) return;
        setTrades(body.trades);
        setFetchedAt(body.fetchedAt);
        setNotice(body.notice);
        setError(null);
        setPhase("ready");
      } catch (caught) {
        if (controller.signal.aborted) return;
        if (caught instanceof DOMException && caught.name === "AbortError") return;
        setError(caught instanceof Error ? caught.message : "Could not load live trades.");
        setPhase("ready");
      }
    })();

    return () => controller.abort();
  }, [selected, refreshKey]);

  const config = NETWORKS[selected];
  const updated = formatTimestamp(fetchedAt);
  const live = autoRefresh && !error;

  return (
    <section data-testid="live-feed" className="mt-6 overflow-hidden rounded-2xl border border-line bg-card" aria-busy={phase !== "ready"}>
      <header className="flex flex-col gap-3 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5" aria-hidden>
              {live ? (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-70" />
              ) : null}
              <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${live ? "bg-good" : error ? "bg-bad" : "bg-faint"}`} />
            </span>
            <h2 className="text-sm font-semibold text-ink">Live On-Chain Activity</h2>
            <span className="text-[11px] uppercase tracking-wide text-faint">{live ? "Live" : autoRefresh ? "Retrying" : "Paused"}</span>
          </div>
          <p className="mt-1 text-[11px] text-faint">
            {config.name}
            {network === "auto" ? " · All networks uses Ethereum for the feed" : ""}
            {updated ? ` · Updated ${updated}` : ""}
            {phase === "refreshing" ? " · Updating…" : ""}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              bypassNext.current = true;
              setRefreshKey((key) => key + 1);
            }}
            className="rounded-full border border-line px-3 py-1.5 text-xs text-muted hover:border-accent hover:text-ink"
          >
            Refresh
          </button>
          <button
            type="button"
            aria-pressed={autoRefresh}
            onClick={() => setAutoRefresh((value) => !value)}
            className={`rounded-full border px-3 py-1.5 text-xs ${autoRefresh ? "border-good/50 text-good" : "border-line text-muted"} hover:border-accent`}
          >
            Auto-refresh {autoRefresh ? "on" : "off"}
          </button>
        </div>
      </header>

      {error ? (
        <p role="alert" className="border-b border-bad/30 bg-bad-dim px-4 py-2 text-xs text-bad">
          {error}
        </p>
      ) : null}
      {notice ? <p className="border-b border-line px-4 py-2 text-xs text-faint">{notice}</p> : null}

      {trades.length === 0 && !error ? (
        <p className="px-4 py-6 text-sm text-muted">
          {phase === "ready" ? `No recent settlements on ${config.shortName}.` : "Reading recent settlement logs…"}
        </p>
      ) : null}

      {trades.length > 0 ? (
        <ul className="max-h-[28rem] overflow-y-auto">
          {trades.map((trade) => {
            const active = activeQuery.trim().toLowerCase() === trade.orderUid.toLowerCase();
            const when = formatTimeAgo(trade.timestamp, now);
            return (
              <li key={`${trade.txHash}-${trade.logIndex}`}>
                <button
                  type="button"
                  data-testid="live-trade"
                  onClick={() => onSelect(trade.orderUid, selected)}
                  className={`flex w-full items-start justify-between gap-3 border-b border-line px-4 py-3 text-left last:border-b-0 hover:bg-card-2 ${active ? "bg-accent-dim" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="block text-sm font-medium text-ink">
                      {trade.sellAmount} {trade.sellSymbol}
                      <span className="px-1.5 text-faint">→</span>
                      {trade.buyAmount} {trade.buySymbol}
                    </span>
                    <span className={`mt-1 block text-xs ${surplusClass(trade.surplus)}`}>
                      {trade.surplus
                        ? `${trade.surplus}${trade.surplusPercent ? ` · ${trade.surplusPercent}` : ""} vs limit`
                        : "Surplus pending"}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block text-xs text-muted">{when}</span>
                    <span className="mt-1 block text-[11px] text-faint">
                      {trade.batchSize > 1 ? `Batch · ${trade.batchSize}` : "Single order"}
                    </span>
                    <span className="mt-1 block font-mono text-[11px] text-faint" title={trade.txHash}>
                      {shortenAddress(trade.txHash)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
