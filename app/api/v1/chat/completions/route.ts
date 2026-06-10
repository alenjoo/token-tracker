import { NextRequest, NextResponse } from "next/server";
import { store } from "@/lib/store";

const OPENAI_API_URL = "https://api.openai.com/v1/chat/completions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Proxy for POST /api/v1/chat/completions
 * Transparently forwards to OpenAI, captures usage data.
 * Supports both streaming and non-streaming responses.
 */
export async function POST(request: NextRequest) {
  const startTime = performance.now();

  // ── Extract system identification headers ────────────────────────────────
  const system = request.headers.get("x-agent-system") || "openclaw";
  const stepLabel = request.headers.get("x-agent-step") || undefined;

  // ── Extract auth ─────────────────────────────────────────────────────────
  const authHeader =
    request.headers.get("authorization") ||
    (process.env.OPENAI_API_KEY ? `Bearer ${process.env.OPENAI_API_KEY}` : "");

  if (!authHeader) {
    return NextResponse.json(
      { error: "No API key provided. Set OPENAI_API_KEY or pass Authorization header." },
      { status: 401 },
    );
  }

  // ── Parse and prepare request body ───────────────────────────────────────
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const model = (body.model as string) || "unknown";
  const isStreaming = Boolean(body.stream);
  const messageCount = Array.isArray(body.messages) ? body.messages.length : undefined;

  // ── NON-STREAMING ────────────────────────────────────────────────────────
  if (!isStreaming) {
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

      // Capture usage
      const usage = responseBody?.usage;
      if (usage) {
        const cachedInputTokens = usage.prompt_tokens_details?.cached_tokens ?? 0;
        store.addCall({
          timestamp: Date.now(),
          system,
          model,
          endpoint: "/v1/chat/completions",
          inputTokens: Math.max(0, (usage.prompt_tokens ?? 0) - cachedInputTokens),
          cachedInputTokens,
          outputTokens: usage.completion_tokens ?? 0,
          reasoningOutputTokens: usage.completion_tokens_details?.reasoning_tokens ?? 0,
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

  // ── STREAMING ────────────────────────────────────────────────────────────
  // Inject stream_options.include_usage to get usage in the final chunk
  const streamBody = {
    ...body,
    stream_options: {
      ...(typeof body.stream_options === "object" && body.stream_options !== null
        ? body.stream_options
        : {}),
      include_usage: true,
    },
  };

  try {
    const upstream = await fetch(OPENAI_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify(streamBody),
    });

    if (!upstream.body) {
      return NextResponse.json({ error: "No stream body from upstream" }, { status: 502 });
    }

    const reader = upstream.body.getReader();
    const decoder = new TextDecoder();
    const encoder = new TextEncoder();

    let usageCaptured = false;

    const stream = new ReadableStream({
      async pull(controller) {
        const { done, value } = await reader.read();
        if (done) {
          controller.close();

          // If we never captured usage, still log the call with zero tokens
          if (!usageCaptured) {
            const latencyMs = Math.round(performance.now() - startTime);
            store.addCall({
              timestamp: Date.now(),
              system,
              model,
              endpoint: "/v1/chat/completions",
              inputTokens: 0,
              outputTokens: 0,
              latencyMs,
              messageCount,
              stepLabel,
            });
          }
          return;
        }

        // Forward the chunk immediately
        controller.enqueue(value);

        // Parse SSE lines to find usage data in the final chunk
        const text = decoder.decode(value, { stream: true });
        const lines = text.split("\n");

        for (const line of lines) {
          if (!line.startsWith("data: ") || line === "data: [DONE]") continue;

          try {
            const payload = JSON.parse(line.slice(6));
            if (payload?.usage) {
              const cachedInputTokens = payload.usage.prompt_tokens_details?.cached_tokens ?? 0;
              const latencyMs = Math.round(performance.now() - startTime);
              store.addCall({
                timestamp: Date.now(),
                system,
                model,
                endpoint: "/v1/chat/completions",
                inputTokens: Math.max(0, (payload.usage.prompt_tokens ?? 0) - cachedInputTokens),
                cachedInputTokens,
                outputTokens: payload.usage.completion_tokens ?? 0,
                reasoningOutputTokens:
                  payload.usage.completion_tokens_details?.reasoning_tokens ?? 0,
                latencyMs,
                messageCount,
                stepLabel,
              });
              usageCaptured = true;
            }
          } catch {
            // Not valid JSON, skip
          }
        }
      },
    });

    return new Response(stream, {
      status: upstream.status,
      headers: {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown proxy error";
    return NextResponse.json({ error: `Proxy stream error: ${message}` }, { status: 502 });
  }
}
