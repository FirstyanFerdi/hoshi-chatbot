import { randomUUID } from "node:crypto";
import { NextRequest } from "next/server";
import { apiError, requireSameOrigin } from "@/lib/api-response";
import { compareChatRequestSchema } from "@/lib/validators/chat";
import { runAgentLoop, type AgentTraceEntry } from "@/server/agent/loop";
import { getEnabledAgentTools } from "@/server/agent/registry";
import type { MessageSource } from "@/server/db/schema";
import { getLLMAdapter } from "@/server/llm/registry";
import type { LLMProviderConfig } from "@/server/llm/types";
import {
  buildRagPromptAppendix,
  searchRelevantChunks,
} from "@/server/rag/retrieval";
import {
  getAttachmentsByIds,
  linkAttachmentsToMessage,
  loadAttachmentImageParts,
} from "@/server/services/attachments";
import {
  buildContextMessages,
  estimateTokens,
  generateConversationTitle,
} from "@/server/services/context";
import {
  createConversation,
  createMessage,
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

  const parsed = compareChatRequestSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      "VALIDATION_ERROR",
      parsed.error.issues[0]?.message ?? "Permintaan bandingkan model tidak valid.",
      400,
    );
  }

  const input = parsed.data;
  let cfgA: LLMProviderConfig | null;
  let cfgB: LLMProviderConfig | null;
  try {
    [cfgA, cfgB] = await Promise.all([
      getProviderRuntimeConfig(input.slotA.providerId),
      getProviderRuntimeConfig(input.slotB.providerId),
    ]);
  } catch (error) {
    return apiError(
      "PROVIDER_KEY_ERROR",
      error instanceof Error ? error.message : "Gagal membaca konfigurasi provider.",
      500,
    );
  }

  if (!cfgA || !cfgB) {
    return apiError(
      "NOT_FOUND",
      "Salah satu provider yang dipilih tidak ditemukan.",
      404,
    );
  }

  const uniqueAttachmentIds = Array.from(new Set(input.attachmentIds));
  if (uniqueAttachmentIds.length > 0) {
    if (cfgA.supportsVision !== true || cfgB.supportsVision !== true) {
      const unsupportedSlot =
        cfgA.supportsVision !== true && cfgB.supportsVision !== true
          ? "Model A dan Model B"
          : cfgA.supportsVision !== true
            ? "Model A"
            : "Model B";
      return apiError(
        "VISION_NOT_SUPPORTED",
        `${unsupportedSlot} tidak mendukung pembacaan gambar. Pilih provider yang mendukung vision di Settings atau hapus lampiran gambar.`,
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
  const compareGroupId = randomUUID();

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
      title = generateConversationTitle(input.content);
      const created = await createConversation({
        projectId: input.projectId ?? null,
        title,
        providerId: input.slotA.providerId,
        model: input.slotA.model,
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
        providerId: input.slotA.providerId,
        model: input.slotA.model,
        mode: input.mode,
      });
    }

    const existingMessages = await getOrderedMessages(conversationId);
    if (existingMessages.length === 0 && title === "Percakapan Baru") {
      title = generateConversationTitle(input.content);
      await updateConversation(conversationId, { title });
    }

    const userMsg = await createMessage({
      conversationId,
      role: "user",
      content: input.content,
      status: "completed",
    });
    userMessageId = userMsg.id;

    if (uniqueAttachmentIds.length > 0) {
      await linkAttachmentsToMessage(uniqueAttachmentIds, userMessageId);
    }

    historyForContext = [
      ...existingMessages.map((msg) => ({ role: msg.role, content: msg.content })),
      { role: "user", content: input.content },
    ];
  } catch {
    return apiError("DB_ERROR", "Gagal menyiapkan percakapan perbandingan.", 500);
  }

  let assistantA;
  let assistantB;
  try {
    [assistantA, assistantB] = await Promise.all([
      createMessage({
        conversationId,
        role: "assistant",
        content: "",
        status: "streaming",
        providerId: input.slotA.providerId,
        model: input.slotA.model,
        compareGroupId,
        compareSlot: "a",
      }),
      createMessage({
        conversationId,
        role: "assistant",
        content: "",
        status: "streaming",
        providerId: input.slotB.providerId,
        model: input.slotB.model,
        compareGroupId,
        compareSlot: "b",
      }),
    ]);
  } catch {
    return apiError("DB_ERROR", "Gagal membuat entri jawaban perbandingan.", 500);
  }

  const allEnabledTools = await getEnabledAgentTools();
  let retrievedSources: MessageSource[] = [];
  let ragAppendix = "";
  let ragDurationMs = 0;

  try {
    const scopeDocs = await listDocuments({
      projectId: activeProjectId,
      conversationId,
    });
    if (scopeDocs.some((d) => d.status === "ready")) {
      const started = Date.now();
      const retrieved = await searchRelevantChunks({
        query: input.content,
        projectId: activeProjectId,
        conversationId,
      });
      retrievedSources = retrieved.map((r) => r.source);
      ragAppendix = buildRagPromptAppendix(retrieved);
      ragDurationMs = Date.now() - started;
    }
  } catch {
    retrievedSources = [];
    ragAppendix = "";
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
        input.content,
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

  const upstreamController = new AbortController();
  const onRequestAbort = () => upstreamController.abort();
  if (request.signal.aborted) {
    upstreamController.abort();
  } else {
    request.signal.addEventListener("abort", onRequestAbort, { once: true });
  }

  const finalConversationId = conversationId;
  const finalTitle = title;
  const resolvedCfgA = cfgA;
  const resolvedCfgB = cfgB;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;

      const safeEnqueue = (event: string, data: unknown) => {
        if (closed || request.signal.aborted) return;
        try {
          controller.enqueue(formatSseEvent(event, data));
        } catch {
          closed = true;
        }
      };

      const runSlot = async (
        slot: "a" | "b",
        providerId: string,
        model: string,
        providerCfg: LLMProviderConfig,
        assistantMessageId: string,
      ) => {
        const slotStart = Date.now();
        const supportsTools = providerCfg.supportsTools !== false;
        const slotTools = supportsTools ? allEnabledTools : [];
        const preTraces: AgentTraceEntry[] = [];

        if (!supportsTools) {
          preTraces.push({
            step: 0,
            kind: "status",
            name: "agent_disabled",
            input: null,
            output: {
              message:
                "Provider/model ini tidak mendukung tool calling. Mode agent dinonaktifkan untuk slot ini.",
            },
            durationMs: null,
          });
        }

        if (retrievedSources.length > 0) {
          preTraces.push({
            step: 0,
            kind: "retrieval",
            name: "rag_retrieval",
            input: { query: input.content.slice(0, 140) },
            output: {
              ok: true,
              summary: `Ditemukan ${retrievedSources.length} chunk relevan.`,
            },
            durationMs: ragDurationMs,
          });
          safeEnqueue("sources", { slot, sources: retrievedSources });
        }

        for (const t of preTraces) {
          if (t.kind === "status") {
            safeEnqueue("status", {
              slot,
              step: t.step,
              name: t.name,
              message: String(t.output?.message ?? ""),
            });
          } else if (t.kind === "retrieval") {
            safeEnqueue("tool_result", {
              slot,
              step: t.step,
              toolCallId: `direct_rag_${slot}`,
              name: t.name,
              ok: true,
              summary: String(t.output?.summary ?? ""),
              durationMs: t.durationMs ?? 0,
              output: t.output ?? {},
            });
          }
        }

        let content = "";
        let inputTokens = 0;
        let outputTokens = 0;
        let finalStatus: "completed" | "stopped" | "error" = "completed";
        let finalSources: MessageSource[] = [...retrievedSources];
        const allTraces: AgentTraceEntry[] = [...preTraces];

        try {
          const adapter = getLLMAdapter(providerCfg.type);
          const loopResult = await runAgentLoop({
            adapter,
            providerCfg,
            model,
            systemPrompt: context.systemPrompt,
            messages: finalLoopMessages,
            temperature: profile.temperature,
            maxTokens: profile.maxTokens,
            tools: slotTools,
            projectId: activeProjectId,
            conversationId: finalConversationId,
            timezone: input.timezone,
            signal: upstreamController.signal,
            emit: (event) => {
              if (event.type === "delta") {
                safeEnqueue("delta", { slot, text: event.text });
              } else if (event.type === "reasoning") {
                safeEnqueue("reasoning", { slot, text: event.text });
              } else if (event.type === "tool_start") {
                safeEnqueue("tool_start", { ...event, slot });
              } else if (event.type === "tool_result") {
                safeEnqueue("tool_result", { ...event, slot });
              } else if (event.type === "sources") {
                safeEnqueue("sources", { slot, sources: event.sources });
              } else if (event.type === "status") {
                safeEnqueue("status", { ...event, slot });
              } else if (event.type === "error") {
                safeEnqueue("error", {
                  slot,
                  code: event.code,
                  message: event.message,
                });
              }
            },
          });

          content = loopResult.content;
          inputTokens = loopResult.inputTokens;
          outputTokens = loopResult.outputTokens;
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
              slot,
              code: "STREAM_ERROR",
              message: "Terjadi gangguan saat menjalankan model perbandingan.",
            });
          }
        }

        const latencyMs = Date.now() - slotStart;
        const effectiveInput =
          inputTokens > 0 ? inputTokens : context.estimatedInputTokens;
        const effectiveOutput =
          outputTokens > 0 ? outputTokens : estimateTokens(content);

        try {
          await updateMessage(assistantMessageId, {
            content,
            status: finalStatus,
            sources: finalSources.length > 0 ? finalSources : null,
          });
          await saveMessageTraces(assistantMessageId, allTraces);
          await logUsage({
            messageId: assistantMessageId,
            providerId,
            model,
            inputTokens: effectiveInput,
            outputTokens: effectiveOutput,
            latencyMs,
          });
        } catch {
          // Jangan melempar error setelah stream selesai.
        }

        safeEnqueue("usage", {
          slot,
          inputTokens: effectiveInput,
          outputTokens: effectiveOutput,
          latencyMs,
        });
        safeEnqueue("done", { slot, status: finalStatus, latencyMs });
      };

      try {
        safeEnqueue("meta", {
          conversationId: finalConversationId,
          title: finalTitle,
          userMessageId,
          compareGroupId,
          slots: {
            a: {
              assistantMessageId: assistantA.id,
              providerId: input.slotA.providerId,
              model: input.slotA.model,
            },
            b: {
              assistantMessageId: assistantB.id,
              providerId: input.slotB.providerId,
              model: input.slotB.model,
            },
          },
          summarizedCount: context.summarizedCount,
        });

        await Promise.all([
          runSlot("a", input.slotA.providerId, input.slotA.model, resolvedCfgA, assistantA.id),
          runSlot("b", input.slotB.providerId, input.slotB.model, resolvedCfgB, assistantB.id),
        ]);

        safeEnqueue("compare_done", { compareGroupId });
      } finally {
        request.signal.removeEventListener("abort", onRequestAbort);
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
