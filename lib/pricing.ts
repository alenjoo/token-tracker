// Pricing per 1M tokens (USD)
type ModelPricing = {
  inputPer1M: number;
  cachedInputPer1M?: number;
  outputPer1M: number;
};

const PRICING: Record<string, ModelPricing> = {
  // OpenAI
  "gpt-4.1": { inputPer1M: 2.0, cachedInputPer1M: 0.5, outputPer1M: 8.0 },
  "gpt-4.1-mini": { inputPer1M: 0.4, cachedInputPer1M: 0.1, outputPer1M: 1.6 },
  "gpt-4.1-nano": { inputPer1M: 0.1, cachedInputPer1M: 0.025, outputPer1M: 0.4 },
  "gpt-4o": { inputPer1M: 2.5, outputPer1M: 10.0 },
  "gpt-4o-mini": { inputPer1M: 0.15, outputPer1M: 0.6 },
  "gpt-5.4": { inputPer1M: 5.0, cachedInputPer1M: 1.25, outputPer1M: 15.0 },
  "gpt-4-turbo": { inputPer1M: 10.0, outputPer1M: 30.0 },
  "gpt-4": { inputPer1M: 30.0, outputPer1M: 60.0 },
  "gpt-3.5-turbo": { inputPer1M: 0.5, outputPer1M: 1.5 },
  "o1": { inputPer1M: 15.0, outputPer1M: 60.0 },
  "o1-mini": { inputPer1M: 3.0, outputPer1M: 12.0 },
  "o1-pro": { inputPer1M: 150.0, outputPer1M: 600.0 },
  "o3": { inputPer1M: 10.0, outputPer1M: 40.0 },
  "o3-mini": { inputPer1M: 1.1, outputPer1M: 4.4 },
  "o4-mini": { inputPer1M: 1.1, outputPer1M: 4.4 },

  // Anthropic
  "claude-3-5-sonnet": { inputPer1M: 3.0, outputPer1M: 15.0 },
  "claude-3-5-haiku": { inputPer1M: 0.8, outputPer1M: 4.0 },
  "claude-3-opus": { inputPer1M: 15.0, outputPer1M: 75.0 },
  "claude-sonnet-4": { inputPer1M: 3.0, outputPer1M: 15.0 },
  "claude-opus-4": { inputPer1M: 15.0, outputPer1M: 75.0 },

  // Google
  "gemini-2.0-flash": { inputPer1M: 0.1, outputPer1M: 0.4 },
  "gemini-2.5-pro": { inputPer1M: 1.25, outputPer1M: 10.0 },
  "gemini-2.5-flash": { inputPer1M: 0.15, outputPer1M: 0.6 },
};

/**
 * Fuzzy-match a model string to a known pricing entry.
 * e.g. "gpt-4o-2024-08-06" matches "gpt-4o"
 */
function findPricing(model: string): ModelPricing | null {
  const lower = model.toLowerCase();

  // Exact match first
  if (PRICING[lower]) return PRICING[lower];

  // Try prefix match (longest first)
  const sorted = Object.keys(PRICING).sort((a, b) => b.length - a.length);
  for (const key of sorted) {
    if (lower.startsWith(key) || lower.includes(key)) {
      return PRICING[key];
    }
  }

  return null;
}

/**
 * Estimate cost in USD for a given model and token counts.
 */
export function estimateCost(
  model: string,
  inputTokens: number,
  outputTokens: number,
  cachedInputTokens = 0,
): number {
  const pricing = findPricing(model);
  if (!pricing) return 0;

  const inputCost = (inputTokens / 1_000_000) * pricing.inputPer1M;
  const cachedInputCost =
    (cachedInputTokens / 1_000_000) * (pricing.cachedInputPer1M ?? pricing.inputPer1M);
  const outputCost = (outputTokens / 1_000_000) * pricing.outputPer1M;

  return inputCost + cachedInputCost + outputCost;
}

/**
 * Get the pricing data for a known model (for display purposes).
 */
export function getModelPricing(model: string): ModelPricing | null {
  return findPricing(model);
}

/**
 * List all known models (for UI dropdowns).
 */
export function listKnownModels(): string[] {
  return Object.keys(PRICING);
}
