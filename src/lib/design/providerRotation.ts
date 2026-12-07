export const DESIGN_PROVIDERS = ["anthropic", "openai", "gemini"] as const;

export type DesignProvider = (typeof DESIGN_PROVIDERS)[number];

export const DESIGN_PROVIDER_LABEL: Record<DesignProvider, string> = {
  anthropic: "Claude",
  openai: "ChatGPT",
  gemini: "Gemini",
};

/** Client-facing model label (keeps version ids readable). */
export function designModelLabel(model: string | null | undefined): string {
  const raw = String(model || "").trim();
  if (!raw) return "version not recorded";
  return raw;
}

export function designAgentHeadline(input: {
  provider?: string | null;
  providerLabel?: string | null;
  model?: string | null;
}): { agent: string; model: string; summary: string } {
  const normalized =
    normalizeDesignProvider(input.provider) ??
    normalizeDesignProvider(input.providerLabel);
  const agent = normalized
    ? DESIGN_PROVIDER_LABEL[normalized]
    : String(input.providerLabel || input.provider || "").trim() || "Unknown AI";
  const model = designModelLabel(input.model);
  return {
    agent,
    model,
    summary:
      model === "version not recorded"
        ? `Created by ${agent}`
        : `Created by ${agent} · ${model}`,
  };
}

export function normalizeDesignProvider(value: unknown): DesignProvider | null {
  const raw = String(value || "")
    .trim()
    .toLowerCase();
  if (!raw) return null;
  if (raw === "anthropic" || raw === "claude") return "anthropic";
  if (raw === "openai" || raw === "gpt" || raw === "chatgpt") return "openai";
  if (raw === "gemini" || raw === "google" || raw === "google_gemini") {
    return "gemini";
  }
  return null;
}

export function nextDesignProvider(
  current: DesignProvider | string | null | undefined,
): DesignProvider {
  const normalized = normalizeDesignProvider(current) ?? "anthropic";
  const index = DESIGN_PROVIDERS.indexOf(normalized);
  return DESIGN_PROVIDERS[(index + 1) % DESIGN_PROVIDERS.length];
}

export function designProviderLabel(
  provider: DesignProvider | string | null | undefined,
): string {
  const normalized = normalizeDesignProvider(provider);
  return normalized ? DESIGN_PROVIDER_LABEL[normalized] : "Unknown";
}
