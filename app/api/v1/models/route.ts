import { NextRequest, NextResponse } from "next/server";

const OPENAI_API_URL = "https://api.openai.com/v1/models";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Proxy for GET /api/v1/models
 * Some agent frameworks call this on startup to verify connectivity.
 */
export async function GET(request: NextRequest) {
  const authHeader =
    request.headers.get("authorization") ||
    (process.env.OPENAI_API_KEY ? `Bearer ${process.env.OPENAI_API_KEY}` : "");

  if (!authHeader) {
    return NextResponse.json(
      { error: "No API key provided." },
      { status: 401 },
    );
  }

  try {
    const upstream = await fetch(OPENAI_API_URL, {
      headers: { Authorization: authHeader },
    });
    const data = await upstream.json();
    return NextResponse.json(data, { status: upstream.status });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: `Proxy error: ${message}` }, { status: 502 });
  }
}
