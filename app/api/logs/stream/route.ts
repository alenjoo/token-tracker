import { store } from "@/lib/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/logs/stream — Server-Sent Events endpoint.
 * Dashboard connects here for real-time token usage updates.
 */
export async function GET() {
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      // Send initial connection event
      controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "connected" })}\n\n`));

      // Subscribe to new calls
      const unsubscribe = store.subscribe((call) => {
        try {
          const event = JSON.stringify({ type: "new_call", call });
          controller.enqueue(encoder.encode(`data: ${event}\n\n`));
        } catch {
          // Client disconnected
          unsubscribe();
        }
      });

      // Send a heartbeat every 30 seconds to keep connection alive
      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ type: "heartbeat" })}\n\n`));
        } catch {
          clearInterval(heartbeat);
          unsubscribe();
        }
      }, 30_000);

      // Cleanup on cancel
      const originalCancel = controller.close.bind(controller);
      void originalCancel; // referenced for docs only
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
