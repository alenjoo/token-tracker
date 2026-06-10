import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type IngestBody = {
  source: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
  reasoningOutputTokens?: number;
  latencyMs?: number;
  stepLabel?: string;
  endpoint?: string;
  messageCount?: number;
  timestamp?: number;
};

/**
 * POST /api/ingest
 *
 * Generic push endpoint for any system wanting to report token usage.
 * Used by openclaw (Option B) or any future integration.
 *
 * Body: IngestBody (see type above)
 * Returns: { id: string; estimatedCost: number }
 */
export async function POST(request: NextRequest) {
  let body: Partial<IngestBody>;
  try {
    body = (await request.json()) as Partial<IngestBody>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const source = typeof body.source === "string" && body.source.trim()
    ? body.source.trim()
    : "unknown";
  const model = typeof body.model === "string" && body.model.trim()
    ? body.model.trim()
    : "unknown";
  const inputTokens = typeof body.inputTokens === "number" ? body.inputTokens : 0;
  const outputTokens = typeof body.outputTokens === "number" ? body.outputTokens : 0;

  if (inputTokens === 0 && outputTokens === 0) {
    return NextResponse.json(
      { error: "At least one of inputTokens or outputTokens must be > 0" },
      { status: 400 },
    );
  }

  const call = store.addCall({
    timestamp: body.timestamp ?? Date.now(),
    system: source,
    model,
    endpoint: body.endpoint ?? "ingest",
    inputTokens,
    cachedInputTokens: body.cachedInputTokens ?? 0,
    outputTokens,
    reasoningOutputTokens: body.reasoningOutputTokens ?? 0,
    latencyMs: body.latencyMs ?? 0,
    messageCount: body.messageCount,
    stepLabel: body.stepLabel,
  });

  return NextResponse.json({ id: call.id, estimatedCost: call.estimatedCost });
}
