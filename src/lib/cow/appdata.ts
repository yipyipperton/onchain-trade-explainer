export interface OrderHook {
  target: string;
  dappId: string | null;
  side: "pre" | "post";
}

export interface AppMeta {
  appCode: string | null;
  orderClass: string | null;
  slippageBips: number | null;
  partnerFeeBps: number | null;
  partnerFeeRecipient: string | null;
  hooks: OrderHook[];
}

export const EMPTY_APP_META: AppMeta = {
  appCode: null,
  orderClass: null,
  slippageBips: null,
  partnerFeeBps: null,
  partnerFeeRecipient: null,
  hooks: [],
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function numberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

function readHooks(metadata: Record<string, unknown> | null): OrderHook[] {
  const hooks = asRecord(metadata?.hooks);
  if (!hooks) return [];
  const out: OrderHook[] = [];
  for (const side of ["pre", "post"] as const) {
    const list = hooks[side];
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      const record = asRecord(entry);
      const target = stringOrNull(record?.target);
      if (!target) continue;
      out.push({ target, dappId: stringOrNull(record?.dappId), side });
    }
  }
  return out;
}

function readPartnerFee(metadata: Record<string, unknown> | null): { bps: number | null; recipient: string | null } {
  const raw = metadata?.partnerFee;
  const entry = Array.isArray(raw) ? asRecord(raw[0]) : asRecord(raw);
  if (!entry) return { bps: null, recipient: null };
  return {
    bps: numberOrNull(entry.volumeBps),
    recipient: stringOrNull(entry.recipient),
  };
}

export function parseAppData(fullAppData: unknown): AppMeta {
  let parsed: unknown = fullAppData;
  if (typeof fullAppData === "string") {
    try {
      parsed = JSON.parse(fullAppData);
    } catch {
      return EMPTY_APP_META;
    }
  }
  const root = asRecord(parsed);
  if (!root) return EMPTY_APP_META;
  const metadata = asRecord(root.metadata);
  const orderClass = asRecord(metadata?.orderClass);
  const quote = asRecord(metadata?.quote);
  const partner = readPartnerFee(metadata);
  return {
    appCode: stringOrNull(root.appCode),
    orderClass: stringOrNull(orderClass?.orderClass),
    slippageBips: numberOrNull(quote?.slippageBips),
    partnerFeeBps: partner.bps,
    partnerFeeRecipient: partner.recipient,
    hooks: readHooks(metadata),
  };
}

export function displayAppCode(code: string | null): string | null {
  if (!code) return null;
  if (/^[A-Za-z0-9+/]+={1,2}$/.test(code)) {
    try {
      const decoded = atob(code);
      if (/^[\x20-\x7e]+$/.test(decoded) && decoded.trim().length > 0) {
        return decoded.trim();
      }
    } catch {
      return code;
    }
  }
  return code;
}

/** Human label for a CoW protocol-fee policy object. */
export function describeFeePolicy(policy: unknown): string {
  const record = asRecord(policy);
  if (!record) return "Protocol fee";
  const volume = asRecord(record.volume);
  if (volume && typeof volume.factor === "number") {
    return `Volume fee (${formatFactor(volume.factor)})`;
  }
  const improvement = asRecord(record.priceImprovement);
  if (improvement && typeof improvement.factor === "number") {
    return `Price-improvement fee (${formatFactor(improvement.factor)} of surplus over the quote)`;
  }
  return "Protocol fee";
}

function formatFactor(factor: number): string {
  if (!Number.isFinite(factor)) return "unknown rate";
  const percent = (factor * 100).toFixed(4).replace(/\.?0+$/, "");
  return `${percent}%`;
}
