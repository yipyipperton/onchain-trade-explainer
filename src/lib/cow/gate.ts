import { COW_API_BASE, type NetworkId } from "../networks";
import type { CowOrder } from "./types";

/**
 * Stay under the public order book's 10 requests/second limit.
 * Three per second leaves room for a click that starts on the same window boundary.
 */
const MAX_PER_SECOND = 3;
const WINDOW_MS = 1_000;
const CACHE_MS = 45_000;

interface Cached {
  at: number;
  status: number;
  json: unknown;
}

const recent: number[] = [];
let tail: Promise<void> = Promise.resolve();
let blockedUntil = 0;
const cache = new Map<string, Cached>();

export function resetCowGate(): void {
  recent.length = 0;
  tail = Promise.resolve();
  blockedUntil = 0;
  cache.clear();
}

export function noteCowRateLimit(ms = 1_100): void {
  blockedUntil = Math.max(blockedUntil, Date.now() + ms);
}

export function cowOrderUrl(network: NetworkId, uid: string): string {
  return `${COW_API_BASE}/${network}/api/v1/orders/${uid}`;
}

export function readCowCache(url: string): { status: number; json: unknown } | null {
  const hit = cache.get(url);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_MS) {
    cache.delete(url);
    return null;
  }
  return { status: hit.status, json: hit.json };
}

export function writeCowCache(url: string, status: number, json: unknown): void {
  if (status !== 200) return;
  cache.set(url, { at: Date.now(), status, json });
}

/** A settlement response contains full orders. Later `GET /orders/{uid}` can reuse them. */
export function rememberOrders(network: NetworkId, orders: CowOrder[]): void {
  const now = Date.now();
  for (const order of orders) {
    cache.set(cowOrderUrl(network, order.uid), { at: now, status: 200, json: order });
  }
}

export function paceCowRequest(): Promise<void> {
  const run = tail.then(async () => {
    for (;;) {
      const now = Date.now();
      if (now < blockedUntil) {
        await new Promise((resolve) => setTimeout(resolve, blockedUntil - now));
        continue;
      }
      while (recent.length > 0 && now - recent[0]! >= WINDOW_MS) recent.shift();
      if (recent.length < MAX_PER_SECOND) {
        recent.push(Date.now());
        return;
      }
      const oldest = recent[0] ?? now;
      const wait = WINDOW_MS - (now - oldest) + 20;
      await new Promise((resolve) => setTimeout(resolve, Math.max(wait, 20)));
    }
  });
  tail = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
