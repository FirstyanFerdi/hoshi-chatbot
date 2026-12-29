import { NextRequest } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { chatRequestSchema } from "@/lib/validators/chat";
import { runAgentLoop, type AgentTraceEntry } from "@/server/agent/loop";
import { getEnabledAgentTools } from "@/server/agent/registry";
import type { MessageSource } from "@/server/db/schema";
import { getLLMAdapter } from "@/server/llm/registry";
import {
  buildRagPromptAppendix,
  searchRelevantChunks,
} from "@/server/rag/retrieval";
import {
  buildContextMessages,
  estimateTokens,
  generateConversationTitle,
} from "@/server/services/context";
import {
  getAttachmentsByIds,
  linkAttachmentsToMessage,
  loadAttachmentImageParts,
} from "@/server/services/attachments";
import {
  createConversation,
  createMessage,
  deleteMessagesFrom,
  getConversationById,
  getOrderedMessages,
  saveMessageTraces,
  updateConversation,
  updateMessage,
} from "@/server/services/conversations";
import { listDocuments } from "@/server/services/documents";
import { composeSystemPrompt } from "@/server/services/modes";
import { getProviderRuntimeConfig } from "@/server/services/providers";
import { getProfileSettings } from "@/server/services/settings";
import { getEnabledSkillsForProject } from "@/server/services/skills";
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

  // Validasi lampiran gambar dan dukungan vision provider sebelum menulis pesan ke DB.
  const uniqueAttachmentIds = Array.from(new Set(input.attachmentIds));
  if (uniqueAttachmentIds.length > 0) {
    if (providerCfg.supportsVision !== true) {
      return apiError(
        "VISION_NOT_SUPPORTED",
        "Provider/model yang dipilih tidak mendukung pembacaan gambar. Aktifkan 'Dukung Vision' pada provider yang kompatibel di Settings atau hapus lampiran gambar.",
        400,
      );
    }
    const foundAttachments = await getAttachmentsByIds(uniqueAttachmentIds);
    if (foundAttachments.length !== uniqueAttachmentIds.length) {
      return apiError(
        "ATTACHMENT_NOT_FOUND",
        "Sebagian lampiran gambar tidak ditemukan. Silakan unggah ulang.",
        400,
      );
    }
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

      if (uniqueAttachmentIds.length > 0) {
        await linkAttachmentsToMessage(uniqueAttachmentIds, userMessageId);
      }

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

  const supportsTools = providerCfg.supportsTools !== false;
  const enabledTools = supportsTools ? await getEnabledAgentTools() : [];
  const searchDocEnabled = enabledTools.some((t) => t.name === "search_documents");

  let readyDocCount = 0;
  try {
    const scopeDocs = await listDocuments({
      projectId: activeProjectId,
      conversationId,
    });
    readyDocCount = scopeDocs.filter((d) => d.status === "ready").length;
  } catch {
    readyDocCount = 0;
  }

  const preTraces: AgentTraceEntry[] = [];
  let retrievedSources: MessageSource[] = [];
  let ragAppendix = "";

  // Jika model tidak mendukung tool calling, matikan agent dan lakukan retrieval langsung bila ada dokumen.
  if (!supportsTools) {
    preTraces.push({
      step: 0,
      kind: "status",
      name: "agent_disabled",
      input: null,
      output: {
        message:
          "Provider/model ini tidak mendukung tool calling. Mode agent dinonaktifkan; retrieval dokumen langsung tetap dijalankan bila tersedia.",
      },
      durationMs: null,
    });
  }

  const shouldRunDirectRag =
    latestUserQuery.length > 0 &&
    readyDocCount > 0 &&
    (!supportsTools || searchDocEnabled);

  if (shouldRunDirectRag) {
    const ragStarted = Date.now();
    try {
      const retrieved = await searchRelevantChunks({
        query: latestUserQuery,
        projectId: activeProjectId,
        conversationId,
      });
      retrievedSources = retrieved.map((r) => r.source);
      ragAppendix = buildRagPromptAppendix(retrieved);

      if (retrievedSources.length > 0) {
        preTraces.push({
          step: 0,
          kind: "retrieval",
          name: "rag_retrieval",
          input: { query: latestUserQuery.slice(0, 140) },
          output: {
            ok: true,
            summary: `Ditemukan ${retrievedSources.length} chunk relevan (${retrievedSources
              .map((s) => `${s.filename}${s.page ? ` hlm.${s.page}` : ""} [${s.score.toFixed(2)}]`)
              .join(", ")}).`,
          },
          durationMs: Date.now() - ragStarted,
        });
      }
    } catch {
      retrievedSources = [];
      ragAppendix = "";
    }
  }

  const projectSkills = await getEnabledSkillsForProject(activeProjectId);

  const effectiveSystemPrompt = composeSystemPrompt({
    basePrompt: profile.systemPrompt,
    displayName: profile.displayName,
    mode: input.mode,
    projectSkills,
    ragAppendix,
  });

  const context = buildContextMessages({
    systemPrompt: effectiveSystemPrompt,
    messages: historyForContext,
    reserveForOutput: Math.min(profile.maxTokens, 2048),
  });

  let finalLoopMessages = context.messages;
  if (uniqueAttachmentIds.length > 0) {
    try {
      const { content: multimodalContent } = await loadAttachmentImageParts(
        uniqueAttachmentIds,
        latestUserQuery,
      );
      if (Array.isArray(multimodalContent) && finalLoopMessages.length > 0) {
        const updated = [...finalLoopMessages];
        for (let i = updated.length - 1; i >= 0; i--) {
          if (updated[i]?.role === "user") {
            updated[i] = { role: "user", content: multimodalContent };
            break;
          }
        }
        finalLoopMessages = updated;
      }
    } catch {
      return apiError("ATTACHMENT_READ_ERROR", "Gagal membaca lampiran gambar.", 500);
    }
  }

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
      let finalSources: MessageSource[] = [...retrievedSources];
      const allTraces: AgentTraceEntry[] = [...preTraces];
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
          agentEnabled: enabledTools.length > 0,
        });

        for (const t of preTraces) {
          if (t.kind === "status") {
            safeEnqueue("status", {
              step: t.step,
              name: t.name,
              message: String(t.output?.message ?? ""),
            });
          } else if (t.kind === "retrieval") {
            safeEnqueue("tool_result", {
              step: t.step,
              toolCallId: "direct_rag",
              name: t.name,
              ok: true,
              summary: String(t.output?.summary ?? ""),
              durationMs: t.durationMs ?? 0,
              output: t.output ?? {},
            });
          }
        }

        if (retrievedSources.length > 0) {
          safeEnqueue("sources", { sources: retrievedSources });
        }

        const loopResult = await runAgentLoop({
          adapter,
          providerCfg,
          model: input.model,
          systemPrompt: context.systemPrompt,
          messages: finalLoopMessages,
          temperature: profile.temperature,
          maxTokens: profile.maxTokens,
          tools: enabledTools,
          projectId: activeProjectId,
          conversationId: finalConversationId,
          timezone: input.timezone,
          signal: upstreamController.signal,
          emit: (event) => {
            if (event.type === "delta") {
              safeEnqueue("delta", { text: event.text });
            } else if (event.type === "reasoning") {
              safeEnqueue("reasoning", { text: event.text });
            } else if (event.type === "tool_start") {
              safeEnqueue("tool_start", event);
            } else if (event.type === "tool_result") {
              safeEnqueue("tool_result", event);
            } else if (event.type === "sources") {
              safeEnqueue("sources", { sources: event.sources });
            } else if (event.type === "status") {
              safeEnqueue("status", event);
            } else if (event.type === "error") {
              safeEnqueue("error", { code: event.code, message: event.message });
            }
          },
        });

        accumulated = loopResult.content;
        inputTokens = loopResult.inputTokens;
        outputTokens = loopResult.outputTokens;
        finishReason = loopResult.finishReason;
        finalStatus = loopResult.finalStatus;
        if (loopResult.sources.length > 0) {
          finalSources = loopResult.sources;
        }
        allTraces.push(...loopResult.traces);
      } catch {
        if (upstreamController.signal.aborted || request.signal.aborted) {
          finalStatus = "stopped";
        } else {
          finalStatus = "error";
          safeEnqueue("error", {
            code: "STREAM_ERROR",
            message: "Terjadi gangguan saat menjalankan agent loop.",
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
            sources: finalSources.length > 0 ? finalSources : null,
          });
          await saveMessageTraces(assistantMessage.id, allTraces);
          await logUsage({
            messageId: assistantMessage.id,
            providerId: input.providerId,
            model: input.model,
            inputTokens: effectiveInput,
            outputTokens: effectiveOutput,
            latencyMs,
          });
        } catch {
          // Jangan melempar error setelah stream ditutup.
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
