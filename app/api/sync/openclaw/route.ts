import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// ── Config ────────────────────────────────────────────────────────────────────

/**
 * Root openclaw data directory.
 *
 * We intentionally SKIP:
 *   rollout-*.jsonl       → exact duplicate of session files, double-counts every call
 *   *.trajectory.jsonl    → raw agent trace with CUMULATIVE token sums, not per-call
 *   config-audit.jsonl    → no usage data at all
 *
 * We ONLY read:
 *   sessions/*.jsonl      → one-line-per-message log; role:assistant + non-zero usage = 1 billed call
 */
const OPENCLAW_ROOT_DIR =
  process.env.OPENCLAW_ROOT_DIR ||
  path.join(os.homedir(), ".openclaw");

// ── Types ─────────────────────────────────────────────────────────────────────

type OpenClawUsage = {
  // openclaw session format uses short keys
  input?: number;
  output?: number;
  cacheRead?: number;
  cacheWrite?: number;
  totalTokens?: number;
  cost?: { total?: number };
  // alternative snake_case keys
  input_tokens?: number;
  output_tokens?: number;
  cache_read_tokens?: number;
  reasoning_output_tokens?: number;
};

type SessionMessage = {
  role: string;
  api?: string;
  model?: string;
  usage?: OpenClawUsage;
  durationMs?: number;
};

type SessionEntry = {
  type: string;
  id?: string;
  timestamp?: string;
  message?: SessionMessage;
};

// ── Session File Parser ────────────────────────────────────────────────────────

/**
 * Parse a single openclaw session *.jsonl file.
 *
 * Only lines matching:
 *   { type: "message", message: { role: "assistant", usage: { input>0 || output>0 } } }
 * represent a real billed LLM API call. Everything else (tool calls, tool results,
 * user messages) is skipped.
 */
function parseSessionFile(filePath: string): {
  id: string;
  timestamp: number;
  model: string;
  endpoint: string;
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningOutputTokens: number;
  latencyMs: number;
  stepLabel: string;
}[] {
  const calls = [];

  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf-8");
  } catch {
    return [];
  }

  const fileLabel = path.basename(filePath, ".jsonl").substring(0, 20);

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    let obj: SessionEntry;
    try {
      obj = JSON.parse(trimmed) as SessionEntry;
    } catch {
      continue;
    }

    if (obj.type !== "message") continue;
    const msg = obj.message;
    if (!msg || msg.role !== "assistant") continue;
    const usage = msg.usage;
    if (!usage) continue;

    // Normalise field names (openclaw uses both "input" and "input_tokens")
    const inputTokens = usage.input ?? usage.input_tokens ?? 0;
    const outputTokens = usage.output ?? usage.output_tokens ?? 0;
    const cachedInputTokens = usage.cacheRead ?? usage.cache_read_tokens ?? 0;
    const reasoningOutputTokens = usage.reasoning_output_tokens ?? 0;

    // Tool-dispatch rows have all zeros — not real billed calls, skip them
    if (inputTokens === 0 && outputTokens === 0) continue;

    // Stable ID built from the message UUID → idempotent re-syncs
    const msgId = obj.id ?? `${fileLabel}-${inputTokens}-${outputTokens}`;
    const id = `openclaw-session-msg-${msgId}`;

    let timestamp = Date.now();
    if (obj.timestamp) {
      const parsed = new Date(obj.timestamp).getTime();
      if (!isNaN(parsed)) timestamp = parsed;
    }

    calls.push({
      id,
      timestamp,
      model: msg.model ?? "unknown",
      endpoint: msg.api ?? "openai-responses",
      inputTokens,
      cachedInputTokens,
      outputTokens,
      reasoningOutputTokens,
      latencyMs: msg.durationMs ?? 0,
      stepLabel: fileLabel,
    });
  }

  return calls;
}

// ── Directory Scanner ──────────────────────────────────────────────────────────

function findSessionFiles(dir: string, fileList: string[] = []): string[] {
  if (!fs.existsSync(dir)) return fileList;

  let entries: string[];
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return fileList;
  }

  for (const entry of entries) {
    const fullPath = path.join(dir, entry);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(fullPath);
    } catch {
      continue;
    }

    if (stat.isDirectory()) {
      const base = entry.toLowerCase();
      if (base === "node_modules" || base === ".tmp" || base === "tmp") continue;
      findSessionFiles(fullPath, fileList);
    } else if (entry.endsWith(".jsonl")) {
      // rollout-*.jsonl = exact duplicate of session data → double-count → SKIP
      if (entry.startsWith("rollout-")) continue;
      // *.trajectory.jsonl = cumulative token sums, not per-call → SKIP
      if (entry.endsWith(".trajectory.jsonl")) continue;
      // audit log has no usage data → SKIP
      if (entry === "config-audit.jsonl") continue;

      fileList.push(fullPath);
    }
  }

  return fileList;
}

// ── Sync Orchestrator ──────────────────────────────────────────────────────────

function syncOpenClawSessions(): {
  synced: number;
  skipped: number;
  errors: string[];
} {
  if (!fs.existsSync(OPENCLAW_ROOT_DIR)) {
    return {
      synced: 0,
      skipped: 0,
      errors: [`openclaw root dir not found: ${OPENCLAW_ROOT_DIR}`],
    };
  }

  const files = findSessionFiles(OPENCLAW_ROOT_DIR);

  if (files.length === 0) {
    return {
      synced: 0,
      skipped: 0,
      errors: [`No session .jsonl files found under ${OPENCLAW_ROOT_DIR}`],
    };
  }

  let synced = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (const filePath of files) {
    const calls = parseSessionFile(filePath);
    for (const call of calls) {
      try {
        store.addCall({
          id: call.id,
          timestamp: call.timestamp,
          system: "openclaw",
          model: call.model,
          endpoint: call.endpoint,
          inputTokens: call.inputTokens,
          cachedInputTokens: call.cachedInputTokens,
          outputTokens: call.outputTokens,
          reasoningOutputTokens: call.reasoningOutputTokens,
          latencyMs: call.latencyMs,
          stepLabel: call.stepLabel,
        });
        synced++;
      } catch {
        // INSERT OR IGNORE handles duplicate IDs silently
        skipped++;
      }
    }
  }

  return { synced, skipped, errors };
}

// ── Route Handler ──────────────────────────────────────────────────────────────

/**
 * GET /api/sync/openclaw
 * Reads openclaw agent session logs and upserts real per-billed-call usage.
 * Safe to call repeatedly — duplicate message IDs are idempotently ignored.
 */
export async function GET() {
  const result = syncOpenClawSessions();
  return NextResponse.json({
    ok: result.errors.length === 0,
    ...result,
    rootDir: OPENCLAW_ROOT_DIR,
  });
}
