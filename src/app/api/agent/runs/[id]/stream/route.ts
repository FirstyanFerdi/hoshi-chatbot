import { NextRequest } from "next/server";
import { apiError } from "@/lib/api-response";
import { uuidParamSchema } from "@/lib/validators/provider";
import {
  getAgentRunDetail,
  getRunEventsAfterSeq,
  subscribeRunEvents,
} from "@/server/harness/orchestrator";

export const dynamic = "force-dynamic";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function encodeSse(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params;
  if (!uuidParamSchema.safeParse(id).success) {
    return apiError("INVALID_ID", "ID run tidak valid.", 400);
  }

  const detail = await getAgentRunDetail(id);
  if (!detail) {
    return apiError("NOT_FOUND", "Run Data Agent tidak ditemukan.", 404);
  }

  const afterSeqRaw = Number(request.nextUrl.searchParams.get("afterSeq") ?? "0");
  const afterSeq = Number.isFinite(afterSeqRaw) && afterSeqRaw >= 0 ? Math.floor(afterSeqRaw) : 0;

  let unsubscribe: (() => void) | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      let lastSeq = afterSeq;

      const send = (chunk: Uint8Array) => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(chunk);
        } catch {
          closed = true;
        }
      };

      try {
        const backlog = await getRunEventsAfterSeq(id, afterSeq);
        for (const ev of backlog) {
          lastSeq = Math.max(lastSeq, ev.seq);
          send(
            encodeSse("harness_event", {
              id: ev.id,
              runId: ev.runId,
              stepId: ev.stepId,
              seq: ev.seq,
              kind: ev.kind,
              payload: ev.payload,
              createdAt: ev.createdAt.toISOString(),
            }),
          );
        }
      } catch {
        // Lanjutkan berlangganan live bila replay backlog gagal sementara.
      }

      unsubscribe = subscribeRunEvents(id, (ev) => {
        if (ev.seq <= lastSeq) return;
        lastSeq = ev.seq;
        send(encodeSse("harness_event", ev));
      });

      heartbeat = setInterval(() => {
        send(new TextEncoder().encode(": keepalive\n\n"));
      }, 15_000);

      request.signal.addEventListener(
        "abort",
        () => {
          closed = true;
          unsubscribe?.();
          if (heartbeat) clearInterval(heartbeat);
          try {
            controller.close();
          } catch {
            // Sudah ditutup.
          }
        },
        { once: true },
      );
    },
    cancel() {
      unsubscribe?.();
      if (heartbeat) clearInterval(heartbeat);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
