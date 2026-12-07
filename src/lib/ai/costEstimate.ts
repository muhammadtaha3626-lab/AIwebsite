import type { AiCostEstimate, AiProvider, AiTokenUsage } from "./responseContract";

/**
 * Configurable per-1M-token rate cards (USD). These are estimates only —
 * operators should update via env / settings; never treat as invoices.
 * Rates are illustrative placeholders, not claims of current provider pricing.
 */
export type RateCard = {
  inputPer1M: number;
  outputPer1M: number;
};

/** Placeholder rate cards — update when live-verified; do not hardcode "latest" models. */
export const DEFAULT_RATE_CARDS: Record<AiProvider, RateCard> = {
  openai: { inputPer1M: 2.5, outputPer1M: 10 },
  gemini: { inputPer1M: 1.25, outputPer1M: 5 },
  anthropic: { inputPer1M: 3, outputPer1M: 15 },
};

export function estimateGenerationCost(input: {
  provider: AiProvider;
  tokenUsage: AiTokenUsage | null | undefined;
  rateCard?: RateCard;
}): AiCostEstimate | null {
  const usage = input.tokenUsage;
  if (!usage) {
    return {
      currency: "USD",
      amount: null,
      basis: "Provider metadata did not include token usage.",
      estimated: true,
    };
  }

  const prompt = usage.promptTokens ?? 0;
  const completion = usage.completionTokens ?? 0;
  if (
    usage.promptTokens == null &&
    usage.completionTokens == null &&
    usage.totalTokens == null
  ) {
    return {
      currency: "USD",
      amount: null,
      basis: "Token fields present but null; cannot estimate cost.",
      estimated: true,
    };
  }

  const rates = input.rateCard ?? DEFAULT_RATE_CARDS[input.provider];
  const amount =
    (prompt / 1_000_000) * rates.inputPer1M +
    (completion / 1_000_000) * rates.outputPer1M;

  return {
    currency: "USD",
    amount: Number(amount.toFixed(6)),
    basis: `Estimate using ${input.provider} rate card input $${rates.inputPer1M}/1M + output $${rates.outputPer1M}/1M (not live billing).`,
    estimated: true,
  };
}

export function normaliseProviderUsage(
  provider: AiProvider,
  raw: Record<string, unknown> | null | undefined,
): AiTokenUsage | null {
  if (!raw) return null;

  if (provider === "openai") {
    return {
      promptTokens: num(raw.prompt_tokens ?? raw.input_tokens),
      completionTokens: num(raw.completion_tokens ?? raw.output_tokens),
      totalTokens: num(raw.total_tokens),
      raw,
    };
  }
  if (provider === "anthropic") {
    const input = num(raw.input_tokens);
    const output = num(raw.output_tokens);
    return {
      promptTokens: input,
      completionTokens: output,
      totalTokens:
        input != null && output != null ? input + output : num(raw.total_tokens),
      raw,
    };
  }
  // gemini
  const prompt = num(
    (raw.promptTokenCount as number | undefined) ??
      (raw.prompt_token_count as number | undefined),
  );
  const completion = num(
    (raw.candidatesTokenCount as number | undefined) ??
      (raw.candidates_token_count as number | undefined),
  );
  const total = num(
    (raw.totalTokenCount as number | undefined) ??
      (raw.total_token_count as number | undefined),
  );
  return {
    promptTokens: prompt,
    completionTokens: completion,
    totalTokens: total,
    raw,
  };
}

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return Math.floor(value);
  }
  return null;
}
