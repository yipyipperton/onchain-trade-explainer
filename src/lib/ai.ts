import type { AiResult, TradeReport } from "./types";

export interface AiProvider {
  provider: "openai" | "anthropic";
  model: string;
  apiKey: string;
}

function envValue(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

/** OpenAI wins when both keys are set. Returns null when neither is configured. */
export function selectProvider(): AiProvider | null {
  const openai = envValue("OPENAI_API_KEY");
  if (openai) {
    return { provider: "openai", model: envValue("OPENAI_MODEL") ?? "gpt-4o-mini", apiKey: openai };
  }
  const anthropic = envValue("ANTHROPIC_API_KEY");
  if (anthropic) {
    return {
      provider: "anthropic",
      model: envValue("ANTHROPIC_MODEL") ?? "claude-3-5-haiku-latest",
      apiKey: anthropic,
    };
  }
  return null;
}

function compactReport(report: TradeReport) {
  return {
    network: report.networkName,
    queryKind: report.queryKind,
    settlement: report.settlement,
    overview: report.overview
      ? { headline: report.overview.headline, lede: report.overview.lede, takeaways: report.overview.takeaways, stats: report.overview.stats }
      : null,
    orders: report.orders.map((order) => ({
      uid: order.uid,
      status: order.status,
      kind: order.kind,
      headline: order.explanation.headline,
      lede: order.explanation.lede,
      quality: order.explanation.quality,
      takeaways: order.explanation.takeaways,
      stats: order.explanation.stats,
      sections: order.explanation.sections.map((section) => ({
        title: section.title,
        paragraphs: section.paragraphs,
        rows: section.rows ?? [],
      })),
    })),
  };
}

const SYSTEM = [
  "You explain a CoW Protocol trade to a competent trader.",
  "Use only the numbers, addresses, and facts in the JSON. Never invent a price, fee, surplus, block, solver, or address.",
  "If a figure is missing, say it was not reported.",
  "Write three short paragraphs: what filled, how the execution compares to the limit and the quote, and what the batch auction means for MEV.",
  "Plain English. No preamble, no bullet list, no disclaimer.",
].join(" ");

async function completeOpenAI(provider: AiProvider, user: string): Promise<string> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      authorization: `Bearer ${provider.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: provider.model,
      temperature: 0.2,
      messages: [
        { role: "system", content: SYSTEM },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`OpenAI returned ${response.status}`);
  const json = (await response.json()) as { choices?: { message?: { content?: string } }[] };
  const text = json.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error("OpenAI returned an empty narrative");
  return text;
}

async function completeAnthropic(provider: AiProvider, user: string): Promise<string> {
  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": provider.apiKey,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: provider.model,
      max_tokens: 800,
      temperature: 0.2,
      system: SYSTEM,
      messages: [{ role: "user", content: user }],
    }),
    signal: AbortSignal.timeout(25_000),
  });
  if (!response.ok) throw new Error(`Anthropic returned ${response.status}`);
  const json = (await response.json()) as { content?: { type?: string; text?: string }[] };
  const text = json.content
    ?.filter((block) => block.type === "text" && block.text)
    .map((block) => block.text)
    .join("\n")
    .trim();
  if (!text) throw new Error("Anthropic returned an empty narrative");
  return text;
}

export async function narrateReport(report: TradeReport): Promise<AiResult> {
  const provider = selectProvider();
  if (!provider) {
    return {
      mode: "deterministic",
      aiAvailable: false,
      provider: null,
      model: null,
      text: null,
      notice: "No OPENAI_API_KEY or ANTHROPIC_API_KEY is configured. The explanation above is computed directly from the order book and does not use a model.",
    };
  }

  const user = `Explain this CoW Protocol trade using only these facts:\n${JSON.stringify(compactReport(report))}`;
  try {
    const text =
      provider.provider === "openai" ? await completeOpenAI(provider, user) : await completeAnthropic(provider, user);
    return {
      mode: provider.provider,
      aiAvailable: true,
      provider: provider.provider,
      model: provider.model,
      text,
      notice: `Narrative written by ${provider.provider === "openai" ? "OpenAI" : "Anthropic"} (${provider.model}) from the figures above. Those figures are not generated by the model.`,
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : "The model request failed";
    return {
      mode: "deterministic",
      aiAvailable: true,
      provider: provider.provider,
      model: provider.model,
      text: null,
      notice: `${reason}. The deterministic explanation is unchanged.`,
    };
  }
}

export function aiAvailability(): Pick<AiResult, "aiAvailable" | "provider" | "model" | "notice"> {
  const provider = selectProvider();
  if (!provider) {
    return {
      aiAvailable: false,
      provider: null,
      model: null,
      notice: "Deterministic engine. Set OPENAI_API_KEY or ANTHROPIC_API_KEY to add a model narrative.",
    };
  }
  return {
    aiAvailable: true,
    provider: provider.provider,
    model: provider.model,
    notice: `AI deep-dive is available via ${provider.provider === "openai" ? "OpenAI" : "Anthropic"} (${provider.model}).`,
  };
}
