import { afterEach, describe, expect, it } from "vitest";
import { selectProvider } from "@/lib/ai";

const KEYS = ["OPENAI_API_KEY", "ANTHROPIC_API_KEY", "OPENAI_MODEL", "ANTHROPIC_MODEL"] as const;

afterEach(() => {
  for (const key of KEYS) delete process.env[key];
});

describe("selectProvider", () => {
  it("stays on the deterministic engine when no key is set", () => {
    expect(selectProvider()).toBeNull();
  });

  it("prefers OpenAI when both keys are present and ignores blank values", () => {
    process.env.OPENAI_API_KEY = "  ";
    process.env.ANTHROPIC_API_KEY = "ant-key";
    expect(selectProvider()?.provider).toBe("anthropic");

    process.env.OPENAI_API_KEY = "sk-test";
    process.env.OPENAI_MODEL = "gpt-4.1-mini";
    const selected = selectProvider();
    expect(selected?.provider).toBe("openai");
    expect(selected?.model).toBe("gpt-4.1-mini");
  });
});
