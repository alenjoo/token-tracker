import { NextResponse } from "next/server";
import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/logs — Returns all captured calls + summary.
 */
export async function GET() {
  return NextResponse.json(store.getSummary());
}

/**
 * DELETE /api/logs — Clears all captured data.
 */
export async function DELETE() {
  store.clear();
  return NextResponse.json({ ok: true, message: "All data cleared." });
}
