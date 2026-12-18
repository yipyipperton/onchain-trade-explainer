"use client";

import { useEffect, useRef, useState } from "react";
import { formatTimeAgo, formatTimestamp, shortenAddress } from "@/lib/format";
import type { LiveTrade, LiveTradesResponse } from "@/lib/live/types";
import { NETWORKS, type NetworkChoice, type NetworkId } from "@/lib/networks";

const AUTO_REFRESH_MS = 30_000;
const CLOCK_MS = 10_000;
const MOBILE_VISIBLE_TRADES = 4;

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
  const [expandedNetwork, setExpandedNetwork] = useState<NetworkId | null>(null);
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
  const live = autoRefresh && !error && Boolean(fetchedAt);
  const feedExpanded = expandedNetwork === selected;

  return (
    <section data-testid="live-feed" className="trade-feed mt-6 overflow-hidden rounded-2xl border border-line bg-card" aria-busy={phase !== "ready"}>
      <header className="flex flex-col gap-3 border-b border-line px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5" aria-hidden>
              {live ? (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-good opacity-70" />
              ) : null}
              <span className={`relative inline-flex h-2.5 w-2.5 rounded-full ${live ? "bg-good" : error ? "bg-bad" : "bg-faint"}`} />
            </span>
            <h2 className="text-base font-semibold tracking-tight text-ink">Live On-Chain Activity</h2>
            <span className="text-[11px] uppercase tracking-wide text-faint">{error ? (autoRefresh ? "Retrying" : "Unavailable") : !autoRefresh ? "Paused" : live ? "Live" : "Connecting"}</span>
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
            className="trade-control"
          >
            Refresh
          </button>
          <button
            type="button"
            aria-pressed={autoRefresh}
            onClick={() => setAutoRefresh((value) => !value)}
            className={`trade-control ${autoRefresh ? "text-good" : ""}`}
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
        <ul id="recent-settlements" className="trade-feed-list" data-expanded={feedExpanded} aria-label="Recent settlements">
          {trades.map((trade, index) => {
            const active = activeQuery.trim().toLowerCase() === trade.orderUid.toLowerCase();
            const when = formatTimeAgo(trade.timestamp, now);
            return (
              <li key={`${trade.txHash}-${trade.logIndex}`} data-mobile-extra={index >= MOBILE_VISIBLE_TRADES}>
                <button
                  type="button"
                  data-testid="live-trade"
                  onClick={() => onSelect(trade.orderUid, selected)}
                  aria-current={active ? "true" : undefined}
                  className={`trade-feed-row !grid-cols-[minmax(0,1fr)] !gap-2.5 sm:!grid-cols-[minmax(0,1fr)_auto] ${active ? "bg-accent-dim" : ""}`}
                >
                  <span className="min-w-0">
                    <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:max-w-xl sm:gap-4">
                      <span className="min-w-0">
                        <span className="block text-[11px] font-medium text-faint">Sold</span>
                        <span className="block break-words text-sm font-semibold tabular-nums text-ink">{trade.sellAmount} <span className="text-muted">{trade.sellSymbol}</span></span>
                      </span>
                      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-accent">
                        <path d="M5 12h14m-6-6 6 6-6 6"/>
                      </svg>
                      <span className="min-w-0">
                        <span className="block text-[11px] font-medium text-faint">Received</span>
                        <span className="block break-words text-sm font-semibold tabular-nums text-ink">{trade.buyAmount} <span className="text-muted">{trade.buySymbol}</span></span>
                      </span>
                    </span>
                    <span className={`mt-2 block text-xs tabular-nums ${surplusClass(trade.surplus)}`}>
                      {trade.surplus
                        ? `${trade.surplus}${trade.surplusPercent ? ` · ${trade.surplusPercent}` : ""} vs limit`
                        : "Surplus pending"}
                    </span>
                  </span>
                  <span className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-line pt-2 text-[11px] leading-4 text-faint sm:flex-col sm:items-end sm:border-t-0 sm:pt-0">
                    <span className="text-muted">{when}</span>
                    <span className="rounded bg-card-2 px-1.5 py-0.5">
                      {trade.batchSize > 1 ? `Batch · ${trade.batchSize}` : "Single order"}
                    </span>
                    <span className="font-mono" title={trade.txHash}>{shortenAddress(trade.txHash)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {trades.length > MOBILE_VISIBLE_TRADES ? (
        <div className="trade-feed-more border-t border-line p-2.5">
          <button
            type="button"
            aria-controls="recent-settlements"
            aria-expanded={feedExpanded}
            className="trade-control w-full"
            onClick={() => setExpandedNetwork(feedExpanded ? null : selected)}
          >
            {feedExpanded ? "Show fewer trades" : `Show all ${trades.length} recent trades`}
          </button>
        </div>
      ) : null}
    </section>
  );
}
