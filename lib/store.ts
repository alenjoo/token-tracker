import { estimateCost } from "./pricing";
import { getDb } from "./db";

// ── Types ──────────────────────────────────────────────────────────────────────

export type CapturedCall = {
  id: string;
  timestamp: number;
  /** Which system produced this call: "ownpager" | "openclaw" | ... */
  system: string;
  model: string;
  endpoint: string;
  inputTokens: number;
  cachedInputTokens?: number;
  outputTokens: number;
  reasoningOutputTokens?: number;
  totalTokens: number;
  latencyMs: number;
  estimatedCost: number;
  messageCount?: number;
  stepLabel?: string;
};

export type SystemSummary = {
  system: string;
  totalInputTokens: number;
  totalCachedInputTokens: number;
  totalOutputTokens: number;
  totalReasoningOutputTokens: number;
  totalTokens: number;
  totalCost: number;
  totalLatencyMs: number;
  avgLatencyMs: number;
  callCount: number;
  tokenEfficiency: number; // output / input ratio
  avgCostPerCall: number;
  latencyPerToken: number; // ms per token
};

export type StoreSummary = {
  systems: SystemSummary[];
  allCalls: CapturedCall[];
  totalCalls: number;
  grandTotalCost: number;
  grandTotalTokens: number;
};

type Subscriber = (call: CapturedCall) => void;

// ── Row ↔ CapturedCall mapping ─────────────────────────────────────────────────

type DbRow = {
  id: string;
  timestamp: number;
  source: string;
  model: string;
  endpoint: string | null;
  input_tokens: number;
  cached_input_tokens: number;
  output_tokens: number;
  reasoning_output_tokens: number;
  total_tokens: number;
  latency_ms: number;
  estimated_cost: number;
  message_count: number | null;
  step_label: string | null;
  ingested_at: number;
};

function rowToCall(row: DbRow): CapturedCall {
  return {
    id: row.id,
    timestamp: row.timestamp,
    system: row.source,
    model: row.model,
    endpoint: row.endpoint ?? "",
    inputTokens: row.input_tokens,
    cachedInputTokens: row.cached_input_tokens,
    outputTokens: row.output_tokens,
    reasoningOutputTokens: row.reasoning_output_tokens,
    totalTokens: row.total_tokens,
    latencyMs: row.latency_ms,
    estimatedCost: row.estimated_cost,
    messageCount: row.message_count ?? undefined,
    stepLabel: row.step_label ?? undefined,
  };
}

// ── Store Class ────────────────────────────────────────────────────────────────

class TokenStore {
  private subscribers: Set<Subscriber> = new Set();

  addCall(
    params: Omit<CapturedCall, "id" | "totalTokens" | "estimatedCost"> & {
      /** Allow override for externally-provided IDs (e.g. openclaw sync) */
      id?: string;
    },
  ): CapturedCall {
    const db = getDb();
    const id =
      params.id ?? `call-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const totalTokens =
      params.inputTokens + (params.cachedInputTokens ?? 0) + params.outputTokens;
    const estimatedCost = estimateCost(
      params.model,
      params.inputTokens,
      params.outputTokens,
      params.cachedInputTokens ?? 0,
    );

    db.prepare(`
      INSERT OR IGNORE INTO token_calls (
        id, timestamp, source, model, endpoint,
        input_tokens, cached_input_tokens, output_tokens, reasoning_output_tokens,
        total_tokens, latency_ms, estimated_cost,
        message_count, step_label, ingested_at
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?,
        ?, ?, ?
      )
    `).run(
      id,
      params.timestamp,
      params.system,
      params.model,
      params.endpoint ?? null,
      params.inputTokens,
      params.cachedInputTokens ?? 0,
      params.outputTokens,
      params.reasoningOutputTokens ?? 0,
      totalTokens,
      params.latencyMs,
      estimatedCost,
      params.messageCount ?? null,
      params.stepLabel ?? null,
      Date.now(),
    );

    const call: CapturedCall = {
      ...params,
      id,
      totalTokens,
      estimatedCost,
    };

    for (const subscriber of this.subscribers) {
      try {
        subscriber(call);
      } catch {
        // subscriber may have disconnected
      }
    }

    return call;
  }

  getCalls(limit = 500): CapturedCall[] {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM token_calls ORDER BY timestamp DESC LIMIT ?`,
      )
      .all(limit) as DbRow[];
    return rows.map(rowToCall).reverse();
  }

  getCallsBySystem(system: string, limit = 500): CapturedCall[] {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT * FROM token_calls WHERE source = ? ORDER BY timestamp DESC LIMIT ?`,
      )
      .all(system, limit) as DbRow[];
    return rows.map(rowToCall).reverse();
  }

  getSummary(): StoreSummary {
    const db = getDb();

    // Per-system aggregates using SQL (fast, no full table scan in JS)
    const systemRows = db
      .prepare(
        `SELECT
           source AS system,
           COUNT(*) AS callCount,
           SUM(input_tokens) AS totalInputTokens,
           SUM(cached_input_tokens) AS totalCachedInputTokens,
           SUM(output_tokens) AS totalOutputTokens,
           SUM(reasoning_output_tokens) AS totalReasoningOutputTokens,
           SUM(total_tokens) AS totalTokens,
           SUM(estimated_cost) AS totalCost,
           SUM(latency_ms) AS totalLatencyMs
         FROM token_calls
         GROUP BY source
         ORDER BY totalCost DESC`,
      )
      .all() as Array<{
      system: string;
      callCount: number;
      totalInputTokens: number;
      totalCachedInputTokens: number;
      totalOutputTokens: number;
      totalReasoningOutputTokens: number;
      totalTokens: number;
      totalCost: number;
      totalLatencyMs: number;
    }>;

    const systems: SystemSummary[] = systemRows.map((row) => ({
      system: row.system,
      totalInputTokens: row.totalInputTokens,
      totalCachedInputTokens: row.totalCachedInputTokens,
      totalOutputTokens: row.totalOutputTokens,
      totalReasoningOutputTokens: row.totalReasoningOutputTokens,
      totalTokens: row.totalTokens,
      totalCost: row.totalCost,
      totalLatencyMs: row.totalLatencyMs,
      avgLatencyMs: row.callCount > 0 ? row.totalLatencyMs / row.callCount : 0,
      callCount: row.callCount,
      tokenEfficiency:
        row.totalInputTokens > 0
          ? row.totalOutputTokens / row.totalInputTokens
          : 0,
      avgCostPerCall: row.callCount > 0 ? row.totalCost / row.callCount : 0,
      latencyPerToken:
        row.totalTokens > 0 ? row.totalLatencyMs / row.totalTokens : 0,
    }));

    const allCalls = this.getCalls(1000);
    const grandTotals = db
      .prepare(
        `SELECT
           COUNT(*) AS totalCalls,
           SUM(estimated_cost) AS grandTotalCost,
           SUM(total_tokens) AS grandTotalTokens
         FROM token_calls`,
      )
      .get() as {
      totalCalls: number;
      grandTotalCost: number;
      grandTotalTokens: number;
    };

    return {
      systems,
      allCalls,
      totalCalls: grandTotals.totalCalls,
      grandTotalCost: grandTotals.grandTotalCost ?? 0,
      grandTotalTokens: grandTotals.grandTotalTokens ?? 0,
    };
  }

  subscribe(callback: Subscriber): () => void {
    this.subscribers.add(callback);
    return () => {
      this.subscribers.delete(callback);
    };
  }

  clear(): void {
    const db = getDb();
    db.exec("DELETE FROM token_calls");
  }
}

// ── Singleton (survives HMR in dev) ────────────────────────────────────────────

const globalStore = globalThis as unknown as { __tokenStore?: TokenStore };

if (!globalStore.__tokenStore) {
  globalStore.__tokenStore = new TokenStore();
}

export const store: TokenStore = globalStore.__tokenStore;
