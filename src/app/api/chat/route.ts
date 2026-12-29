import { NextRequest } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { chatRequestSchema } from "@/lib/validators/chat";
import { getLLMAdapter } from "@/server/llm/registry";
import {
  buildRagPromptAppendix,
  searchRelevantChunks,
} from "@/server/rag/retrieval";
import type { MessageSource } from "@/server/db/schema";
import {
  buildContextMessages,
  estimateTokens,
  generateConversationTitle,
} from "@/server/services/context";
import {
  createConversation,
  createMessage,
  deleteMessagesFrom,
  getConversationById,
  getOrderedMessages,
  updateConversation,
  updateMessage,
} from "@/server/services/conversations";
import { getProviderRuntimeConfig } from "@/server/services/providers";
import { getProfileSettings } from "@/server/services/settings";
import { logUsage } from "@/server/services/usage";

export const dynamic = "force-dynamic";

function formatSseEvent(event: string, data: unknown): Uint8Array {
  return new TextEncoder().encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export async function POST(request: NextRequest) {
  const originError = requireSameOrigin(request);
  if (originError) return originError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("INVALID_JSON", "Body permintaan harus berupa JSON valid.", 400);
  }

  const parsed = chatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Permintaan chat tidak valid.",
      400,
    );
  }

  const input = parsed.data;
  let providerCfg;
  try {
    providerCfg = await getProviderRuntimeConfig(input.providerId);
  } catch (error) {
    return apiError(
      "PROVIDER_KEY_ERROR",
      error instanceof Error
        ? error.message
        : "Gagal membaca konfigurasi provider.",
      500,
    );
  }

  if (!providerCfg) {
    return apiError("NOT_FOUND", "Provider tidak ditemukan.", 404);
  }

  const profile = await getProfileSettings();

  let conversationId = input.conversationId;
  let activeProjectId: string | null = input.projectId ?? null;
  let title = "Percakapan Baru";
  let userMessageId = "";
  let historyForContext: Array<{
    role: "user" | "assistant" | "system" | "tool";
    content: string;
  }> = [];

  try {
    if (!conversationId) {
      title = generateConversationTitle(input.content ?? "");
      const created = await createConversation({
        projectId: input.projectId ?? null,
        title,
        providerId: input.providerId,
        model: input.model,
        mode: input.mode,
      });
      conversationId = created.id;
      activeProjectId = created.projectId;
    } else {
      const existing = await getConversationById(conversationId);
      if (!existing) {
        return apiError("NOT_FOUND", "Percakapan tidak ditemukan.", 404);
      }
      title = existing.title;
      activeProjectId = existing.projectId;
      await updateConversation(conversationId, {
        providerId: input.providerId,
        model: input.model,
        mode: input.mode,
      });
    }

    if (input.editMessageId) {
      const { target, remaining } = await deleteMessagesFrom(
        conversationId,
        input.editMessageId,
        false,
      );
      if (!target || target.role !== "user") {
        return apiError("NOT_FOUND", "Pesan pengguna yang akan diedit tidak ditemukan.", 404);
      }

      const updatedText = input.content ?? "";
      await updateMessage(target.id, { content: updatedText, status: "completed" });
      userMessageId = target.id;

      // Jika pesan pertama yang diedit, perbarui judul hanya bila masih default.
      if (remaining.length === 1 && title === "Percakapan Baru") {
        title = generateConversationTitle(updatedText);
        await updateConversation(conversationId, { title });
      }

      historyForContext = remaining.map((msg) => ({
        role: msg.role,
        content: msg.id === target.id ? updatedText : msg.content,
      }));
    } else if (input.regenerateMessageId) {
      const { target, remaining } = await deleteMessagesFrom(
        conversationId,
        input.regenerateMessageId,
        true,
      );
      if (!target || target.role !== "assistant") {
        return apiError("NOT_FOUND", "Pesan asisten untuk diulangi tidak ditemukan.", 404);
      }

      const lastUser = [...remaining].reverse().find((m) => m.role === "user");
      if (!lastUser) {
        return apiError("BAD_REQUEST", "Tidak ada pesan pengguna sebelumnya untuk diulangi.", 400);
      }
      userMessageId = lastUser.id;
      historyForContext = remaining.map((msg) => ({
        role: msg.role,
        content: msg.content,
      }));
    } else {
      const existingMessages = await getOrderedMessages(conversationId);
      const userContent = input.content ?? "";

      if (existingMessages.length === 0 && title === "Percakapan Baru") {
        title = generateConversationTitle(userContent);
        await updateConversation(conversationId, { title });
      }

      const userMsg = await createMessage({
        conversationId,
        role: "user",
        content: userContent,
        status: "completed",
      });
      userMessageId = userMsg.id;

      historyForContext = [
        ...existingMessages.map((msg) => ({ role: msg.role, content: msg.content })),
        { role: "user", content: userContent },
      ];
    }
  } catch {
    return apiError("DB_ERROR", "Gagal menyiapkan pesan di database.", 500);
  }

  let assistantMessage;
  try {
    assistantMessage = await createMessage({
      conversationId,
      role: "assistant",
      content: "",
      status: "streaming",
      providerId: input.providerId,
      model: input.model,
    });
  } catch {
    return apiError("DB_ERROR", "Gagal membuat entri jawaban di database.", 500);
  }

  const latestUserQuery =
    [...historyForContext].reverse().find((m) => m.role === "user")?.content ?? "";

  let retrievedSources: MessageSource[] = [];
  let ragAppendix = "";
  if (latestUserQuery) {
    try {
      const retrieved = await searchRelevantChunks({
        query: latestUserQuery,
        projectId: activeProjectId,
        conversationId,
      });
      retrievedSources = retrieved.map((r) => r.source);
      ragAppendix = buildRagPromptAppendix(retrieved);
    } catch {
      // Jika retrieval gagal sementara (mis. model belum terunduh saat offline), chat tetap berjalan tanpa memutus UX.
      retrievedSources = [];
      ragAppendix = "";
    }
  }

  const effectiveSystemPrompt = ragAppendix
    ? `${profile.systemPrompt}\n\n${ragAppendix}`
    : profile.systemPrompt;

  const context = buildContextMessages({
    systemPrompt: effectiveSystemPrompt,
    messages: historyForContext,
    reserveForOutput: Math.min(profile.maxTokens, 2048),
  });

  const adapter = getLLMAdapter(providerCfg.type);
  const startTime = Date.now();
  const upstreamController = new AbortController();

  const onRequestAbort = () => {
    upstreamController.abort();
  };
  if (request.signal.aborted) {
    upstreamController.abort();
  } else {
    request.signal.addEventListener("abort", onRequestAbort, { once: true });
  }

  const finalConversationId = conversationId;
  const finalTitle = title;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let accumulated = "";
      let inputTokens = 0;
      let outputTokens = 0;
      let finishReason: string | undefined;
      let finalStatus: "completed" | "stopped" | "error" = "completed";
      let closed = false;

      const safeEnqueue = (event: string, data: unknown) => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(formatSseEvent(event, data));
        } catch {
          closed = true;
        }
      };

      try {
        safeEnqueue("meta", {
          conversationId: finalConversationId,
          title: finalTitle,
          userMessageId,
          assistantMessageId: assistantMessage.id,
          providerId: input.providerId,
          model: input.model,
          summarizedCount: context.summarizedCount,
        });

        if (retrievedSources.length > 0) {
          safeEnqueue("sources", { sources: retrievedSources });
        }

        for await (const event of adapter.stream(
          { ...providerCfg, timeoutMs: 60_000 },
          {
            model: input.model,
            systemPrompt: context.systemPrompt,
            messages: context.messages,
            temperature: profile.temperature,
            maxTokens: profile.maxTokens,
          },
          upstreamController.signal,
        )) {
          if (upstreamController.signal.aborted || request.signal.aborted) {
            finalStatus = "stopped";
            break;
          }

          if (event.type === "delta") {
            accumulated += event.text;
            safeEnqueue("delta", { text: event.text });
          } else if (event.type === "reasoning") {
            safeEnqueue("reasoning", { text: event.text });
          } else if (event.type === "usage") {
            inputTokens = event.inputTokens;
            outputTokens = event.outputTokens;
          } else if (event.type === "error") {
            if (event.code === "ABORTED") {
              finalStatus = "stopped";
            } else {
              finalStatus = "error";
              if (!accumulated) {
                accumulated = "";
              }
              safeEnqueue("error", {
                code: event.code,
                message: event.message,
              });
            }
            break;
          } else if (event.type === "done") {
            finishReason = event.finishReason;
          }
        }
      } catch {
        if (upstreamController.signal.aborted || request.signal.aborted) {
          finalStatus = "stopped";
        } else {
          finalStatus = "error";
          safeEnqueue("error", {
            code: "STREAM_ERROR",
            message: "Terjadi gangguan saat mengalirkan jawaban dari provider.",
          });
        }
      } finally {
        request.signal.removeEventListener("abort", onRequestAbort);
        const latencyMs = Date.now() - startTime;

        const effectiveInput =
          inputTokens > 0 ? inputTokens : context.estimatedInputTokens;
        const effectiveOutput =
          outputTokens > 0 ? outputTokens : estimateTokens(accumulated);

        try {
          await updateMessage(assistantMessage.id, {
            content: accumulated,
            status: finalStatus,
            sources: retrievedSources.length > 0 ? retrievedSources : null,
          });
          await logUsage({
            messageId: assistantMessage.id,
            providerId: input.providerId,
            model: input.model,
            inputTokens: effectiveInput,
            outputTokens: effectiveOutput,
            latencyMs,
          });
        } catch {
          // Jangan melempar error setelah stream selesai agar respons tidak rusak.
        }

        safeEnqueue("usage", {
          inputTokens: effectiveInput,
          outputTokens: effectiveOutput,
          latencyMs,
        });
        safeEnqueue("done", {
          status: finalStatus,
          finishReason,
          latencyMs,
        });

        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream sudah ditutup klien.
          }
        }
      }
    },
    cancel() {
      upstreamController.abort();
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
