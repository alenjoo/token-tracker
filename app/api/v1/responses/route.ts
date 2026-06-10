import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/store";

const OPENAI_API_URL = "https://api.openai.com/v1/responses";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Proxy for POST /api/v1/responses.
 * This is the endpoint OwnPager uses, so it lets the token verifier capture
 * OwnPager calls without changing OwnPager's transport shape.
 */
export async function POST(request: NextRequest) {
  const startTime = performance.now();
  const system = request.headers.get("x-agent-system") || "ownpager";
  const stepLabel = request.headers.get("x-agent-step") || undefined;
  const authHeader =
    request.headers.get("authorization") ||
    (process.env.OPENAI_API_KEY ? `Bearer ${process.env.OPENAI_API_KEY}` : "");

  if (!authHeader) {
    return NextResponse.json(
      { error: "No API key provided. Set OPENAI_API_KEY or pass Authorization header." },
      { status: 401 },
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const model = (body.model as string) || "unknown";
  const messageCount = Array.isArray(body.input) ? body.input.length : undefined;

  try {
    const upstream = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify(body),
    });

    const latencyMs = Math.round(performance.now() - startTime);
    const responseBody = await upstream.json();
    const usage = responseBody?.usage;

    if (usage) {
      const cachedInputTokens = usage.input_tokens_details?.cached_tokens ?? 0;
      store.addCall({
        timestamp: Date.now(),
        system,
        model,
        endpoint: "/v1/responses",
        inputTokens: Math.max(0, (usage.input_tokens ?? 0) - cachedInputTokens),
        cachedInputTokens,
        outputTokens: usage.output_tokens ?? 0,
        reasoningOutputTokens: usage.output_tokens_details?.reasoning_tokens ?? 0,
        latencyMs,
        messageCount,
        stepLabel,
      });
    }

    return NextResponse.json(responseBody, { status: upstream.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown proxy error";
    return NextResponse.json({ error: `Proxy error: ${message}` }, { status: 502 });
  }
}
