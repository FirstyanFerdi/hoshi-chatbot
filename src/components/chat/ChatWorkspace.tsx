"use client";

import Link from "next/link";
import {
  AlertCircle,
  Check,
  Folder,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { DocumentPanel } from "@/components/documents/DocumentPanel";
import { AppShell } from "@/components/layout/AppShell";
import { HealthBadge } from "@/components/layout/HealthBadge";
import { HoshiLogo } from "@/components/layout/HoshiLogo";
import { formatConversationToMarkdown } from "@/lib/export-markdown";
import { parseSseStream } from "@/lib/sse";
import { PROJECT_STATUS_LABELS } from "@/lib/validators/project";
import type { ConversationSummary, MessageDTO } from "@/server/services/conversations";
import type { ProjectDetail, ProjectSummary, SkillSummary } from "@/server/services/projects";
import type { ProviderPublic } from "@/server/services/providers";
import type { UsageSummary } from "@/server/services/usage";
import { MessageBubble, type ChatMessageItem } from "./MessageBubble";
import { ShareMenu } from "./ShareMenu";

interface ChatWorkspaceProps {
  initialConversation?: ConversationSummary | null;
  initialMessages?: MessageDTO[];
  initialConversations: ConversationSummary[];
  initialUsage: UsageSummary;
  providers: ProviderPublic[];
  initialProjects?: ProjectSummary[];
  availableSkills?: SkillSummary[];
  initialProjectId?: string | null;
}

export function ChatWorkspace({
  initialConversation = null,
  initialMessages = [],
  initialConversations,
  initialUsage,
  providers,
  initialProjects = [],
  availableSkills = [],
  initialProjectId = null,
}: ChatWorkspaceProps) {
  const [conversations, setConversations] =
    useState<ConversationSummary[]>(initialConversations);
  const [projects, setProjects] = useState<ProjectSummary[]>(initialProjects);
  const [conversationId, setConversationId] = useState<string | null>(
    initialConversation?.id ?? null,
  );
  const [projectId, setProjectId] = useState<string | null>(
    initialConversation?.projectId ?? initialProjectId ?? null,
  );
  const [title, setTitle] = useState(
    initialConversation?.title ?? "Percakapan Baru",
  );
  const [editingHeaderTitle, setEditingHeaderTitle] = useState(false);
  const [headerTitleDraft, setHeaderTitleDraft] = useState(title);
  const [showSkillPicker, setShowSkillPicker] = useState(false);

  const [messages, setMessages] = useState<ChatMessageItem[]>(initialMessages);
  const [usage, setUsage] = useState<UsageSummary>(initialUsage);
  const [summarizedCount, setSummarizedCount] = useState(0);

  const defaultProvider =
    providers.find((p) => p.id === initialConversation?.providerId) ??
    providers[0] ??
    null;

  const [providerId, setProviderId] = useState<string>(defaultProvider?.id ?? "");
  const [model, setModel] = useState<string>(
    initialConversation?.model ?? defaultProvider?.defaultModel ?? "",
  );
  const [availableModels, setAvailableModels] = useState<string[]>([]);
  const [loadingModels, setLoadingModels] = useState(false);

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const activeProject = projectId
    ? projects.find((p) => p.id === projectId) ?? null
    : null;

  useEffect(() => {
    if (streaming || messages.length > initialMessages.length) {
      endRef.current?.scrollIntoView({ behavior: streaming ? "auto" : "smooth" });
    }
  }, [messages.length, streaming, initialMessages.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function refreshSidebarData() {
    try {
      const [convRes, usageRes] = await Promise.all([
        fetch("/api/conversations", { cache: "no-store" }),
        fetch("/api/usage/summary", { cache: "no-store" }),
      ]);
      if (convRes.ok) {
        const json = (await convRes.json()) as { data?: ConversationSummary[] };
        if (json.data) setConversations(json.data);
      }
      if (usageRes.ok) {
        const json = (await usageRes.json()) as { data?: UsageSummary };
        if (json.data) setUsage(json.data);
      }
    } catch {
      // Abaikan gangguan refresh sekunder.
    }
  }

  async function handleAssignProject(nextProjectId: string) {
    const resolved = nextProjectId || null;
    setProjectId(resolved);
    setShowSkillPicker(false);
    if (!conversationId) return;

    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: resolved }),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: ConversationSummary };
        if (json.data) {
          setConversations((prev) =>
            prev.map((c) => (c.id === conversationId ? json.data! : c)),
          );
        }
      }
    } catch {
      setErrorBanner("Gagal memperbarui kaitan project.");
    }
  }

  async function handleToggleProjectSkill(skillId: string) {
    if (!activeProject) return;
    const prevProjects = projects;
    const currentIds = activeProject.skills.map((s) => s.id);
    const nextIds = currentIds.includes(skillId)
      ? currentIds.filter((id) => id !== skillId)
      : [...currentIds, skillId];

    // Perbarui UI secara optimistik agar checkbox langsung merespons klik.
    const nextSkills = availableSkills.filter((s) => nextIds.includes(s.id));
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProject.id ? { ...p, skills: nextSkills } : p,
      ),
    );

    try {
      const res = await fetch(`/api/projects/${activeProject.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ skillIds: nextIds }),
      });
      if (!res.ok) {
        setProjects(prevProjects);
        setErrorBanner("Gagal memperbarui skill project.");
        return;
      }
      const json = (await res.json()) as { data?: ProjectDetail };
      const updated = json.data;
      if (!updated) return;
      setProjects((prev) =>
        prev.map((p) =>
          p.id === updated.id
            ? {
                ...p,
                skills: updated.skills,
                updatedAt: updated.updatedAt,
              }
            : p,
        ),
      );
    } catch {
      setProjects(prevProjects);
      setErrorBanner("Gagal memperbarui skill project.");
    }
  }

  async function handleCopyConversationMarkdown(): Promise<boolean> {
    if (!conversationId) return false;
    const nowIso = new Date().toISOString();
    const markdown = formatConversationToMarkdown(
      {
        id: conversationId,
        projectId,
        title,
        providerId,
        model: model || null,
        mode: initialConversation?.mode ?? "umum",
        createdAt: initialConversation?.createdAt ?? nowIso,
        updatedAt: initialConversation?.updatedAt ?? nowIso,
        messages,
      },
      { projectName: activeProject?.name ?? null },
    );

    try {
      await navigator.clipboard.writeText(markdown);
      return true;
    } catch {
      const area = document.createElement("textarea");
      area.value = markdown;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      document.body.removeChild(area);
      return true;
    }
  }

  async function handleProviderChange(nextId: string) {
    setProviderId(nextId);
    setAvailableModels([]);
    const found = providers.find((p) => p.id === nextId);
    setModel(found?.defaultModel ?? "");
  }

  async function handleFetchModels() {
    if (!providerId) return;
    setLoadingModels(true);
    setErrorBanner(null);
    try {
      const res = await fetch(`/api/providers/${providerId}/models`, {
        cache: "no-store",
      });
      const json = (await res.json()) as {
        data?: { models: string[] };
        error?: { message?: string };
      };
      if (!res.ok) {
        setErrorBanner(
          `${json.error?.message ?? "Gagal mengambil model."} Ketik nama model secara manual.`,
        );
        return;
      }
      const models = json.data?.models ?? [];
      setAvailableModels(models);
      if (!model.trim() && models[0]) {
        setModel(models[0]);
      }
    } catch {
      setErrorBanner("Tidak dapat mengambil daftar model dari provider.");
    } finally {
      setLoadingModels(false);
    }
  }

  async function handleSaveHeaderTitle() {
    const trimmed = headerTitleDraft.trim();
    if (!conversationId || !trimmed) {
      setEditingHeaderTitle(false);
      return;
    }
    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      if (res.ok) {
        const json = (await res.json()) as { data?: ConversationSummary };
        if (json.data) {
          setTitle(json.data.title);
          setConversations((prev) =>
            prev.map((c) => (c.id === conversationId ? json.data! : c)),
          );
        }
      }
    } finally {
      setEditingHeaderTitle(false);
    }
  }

  async function streamChat(params: {
    content?: string;
    editMessageId?: string;
    regenerateMessageId?: string;
  }) {
    if (!providerId) {
      setErrorBanner("Tambahkan dan pilih provider LLM terlebih dahulu di Settings.");
      return;
    }
    if (!model.trim()) {
      setErrorBanner("Pilih atau ketik nama model terlebih dahulu.");
      return;
    }

    setErrorBanner(null);
    setStreaming(true);

    const tempUserId = `temp-user-${Date.now()}`;
    const tempAssistantId = `temp-assistant-${Date.now()}`;
    const nowIso = new Date().toISOString();

    if (params.editMessageId) {
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === params.editMessageId);
        if (idx === -1) return prev;
        const edited = prev[idx]!;
        return [
          ...prev.slice(0, idx),
          { ...edited, content: params.content ?? edited.content },
          {
            id: tempAssistantId,
            conversationId: conversationId ?? "",
            role: "assistant",
            content: "",
            status: "streaming",
            providerId,
            model: model.trim(),
            compareGroupId: null,
            compareSlot: null,
            sources: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ];
      });
    } else if (params.regenerateMessageId) {
      setMessages((prev) => {
        const idx = prev.findIndex((m) => m.id === params.regenerateMessageId);
        if (idx === -1) return prev;
        return [
          ...prev.slice(0, idx),
          {
            id: tempAssistantId,
            conversationId: conversationId ?? "",
            role: "assistant",
            content: "",
            status: "streaming",
            providerId,
            model: model.trim(),
            compareGroupId: null,
            compareSlot: null,
            sources: null,
            createdAt: nowIso,
            updatedAt: nowIso,
          },
        ];
      });
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: tempUserId,
          conversationId: conversationId ?? "",
          role: "user",
          content: params.content ?? "",
          status: "completed",
          providerId: null,
          model: null,
          compareGroupId: null,
          compareSlot: null,
          sources: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
        {
          id: tempAssistantId,
          conversationId: conversationId ?? "",
          role: "assistant",
          content: "",
          status: "streaming",
          providerId,
          model: model.trim(),
          compareGroupId: null,
          compareSlot: null,
          sources: null,
          createdAt: nowIso,
          updatedAt: nowIso,
        },
      ]);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    let activeAssistantId = tempAssistantId;
    let finalStopped = false;

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: conversationId ?? undefined,
          projectId: conversationId ? undefined : projectId,
          content: params.content,
          providerId,
          model: model.trim(),
          mode: initialConversation?.mode ?? "umum",
          attachmentIds: [],
          timezone:
            typeof Intl !== "undefined"
              ? Intl.DateTimeFormat().resolvedOptions().timeZone
              : undefined,
          editMessageId: params.editMessageId,
          regenerateMessageId: params.regenerateMessageId,
        }),
      });

      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        const msg = json.error?.message ?? "Gagal memulai streaming chat.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAssistantId
              ? { ...m, status: "error", errorMessage: msg }
              : m,
          ),
        );
        return;
      }

      if (!res.body) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAssistantId
              ? {
                  ...m,
                  status: "error",
                  errorMessage: "Server tidak mengembalikan stream SSE.",
                }
              : m,
          ),
        );
        return;
      }

      for await (const sse of parseSseStream(res.body)) {
        let payload: Record<string, unknown>;
        try {
          payload = JSON.parse(sse.data) as Record<string, unknown>;
        } catch {
          continue;
        }

        if (sse.event === "meta") {
          const realConvId = String(payload.conversationId ?? "");
          const realTitle = String(payload.title ?? "Percakapan Baru");
          const realUserId = String(payload.userMessageId ?? tempUserId);
          const realAssistantId = String(payload.assistantMessageId ?? tempAssistantId);
          const sumCount =
            typeof payload.summarizedCount === "number"
              ? payload.summarizedCount
              : 0;

          activeAssistantId = realAssistantId;
          setSummarizedCount(sumCount);

          if (realConvId && realConvId !== conversationId) {
            setConversationId(realConvId);
            setTitle(realTitle);
            window.history.replaceState(null, "", `/chat/${realConvId}`);
          } else if (realTitle) {
            setTitle(realTitle);
          }

          setMessages((prev) =>
            prev.map((m) => {
              if (m.id === tempUserId) {
                return { ...m, id: realUserId, conversationId: realConvId };
              }
              if (m.id === tempAssistantId) {
                return { ...m, id: realAssistantId, conversationId: realConvId };
              }
              return m;
            }),
          );
        } else if (sse.event === "delta") {
          const text = String(payload.text ?? "");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? { ...m, content: m.content + text }
                : m,
            ),
          );
        } else if (sse.event === "reasoning") {
          const text = String(payload.text ?? "");
          setMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? { ...m, reasoning: (m.reasoning ?? "") + text }
                : m,
            ),
          );
        } else if (sse.event === "sources") {
          const sources = Array.isArray(payload.sources)
            ? (payload.sources as MessageDTO["sources"])
            : null;
          if (sources) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === activeAssistantId ? { ...m, sources } : m,
              ),
            );
          }
        } else if (sse.event === "tool_result") {
          const startId = `start-${String(payload.toolCallId ?? "")}`;
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== activeAssistantId) return m;
              const matchedStart = (m.traces ?? []).find(
                (t) => t.id === startId,
              );
              const newTrace = {
                id: `${activeAssistantId}-${String(payload.toolCallId ?? Date.now())}-${String(payload.step ?? 0)}`,
                messageId: activeAssistantId,
                step: typeof payload.step === "number" ? payload.step : 1,
                kind:
                  payload.name === "search_documents" || payload.name === "rag_retrieval"
                    ? ("retrieval" as const)
                    : payload.ok === false
                      ? ("error" as const)
                      : ("tool_result" as const),
                name: String(payload.name ?? "tool"),
                input: matchedStart?.input ?? null,
                output: {
                  ok: payload.ok !== false,
                  summary: String(payload.summary ?? ""),
                },
                durationMs:
                  typeof payload.durationMs === "number" ? payload.durationMs : null,
                createdAt: new Date().toISOString(),
              };
              return { ...m, traces: [...(m.traces ?? []), newTrace] };
            }),
          );
        } else if (sse.event === "tool_start") {
          const startedInput =
            payload.input && typeof payload.input === "object"
              ? (payload.input as Record<string, unknown>)
              : null;
          const startedTrace = {
            id: `start-${String(payload.toolCallId ?? Date.now())}`,
            messageId: activeAssistantId,
            step: typeof payload.step === "number" ? payload.step : 1,
            kind: "tool_call" as const,
            name: String(payload.name ?? "tool"),
            input: startedInput,
            output: null,
            durationMs: null,
            createdAt: new Date().toISOString(),
          };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? { ...m, traces: [...(m.traces ?? []), startedTrace] }
                : m,
            ),
          );
        } else if (sse.event === "status") {
          const statusTrace = {
            id: `status-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            messageId: activeAssistantId,
            step: typeof payload.step === "number" ? payload.step : 0,
            kind: "status" as const,
            name: String(payload.name ?? "status"),
            input: null,
            output: { message: String(payload.message ?? "") },
            durationMs: null,
            createdAt: new Date().toISOString(),
          };
          setMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? { ...m, traces: [...(m.traces ?? []), statusTrace] }
                : m,
            ),
          );
        } else if (sse.event === "usage") {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? {
                    ...m,
                    inputTokens:
                      typeof payload.inputTokens === "number"
                        ? payload.inputTokens
                        : m.inputTokens,
                    outputTokens:
                      typeof payload.outputTokens === "number"
                        ? payload.outputTokens
                        : m.outputTokens,
                    latencyMs:
                      typeof payload.latencyMs === "number"
                        ? payload.latencyMs
                        : m.latencyMs,
                  }
                : m,
            ),
          );
        } else if (sse.event === "error") {
          const errText = String(
            payload.message ?? "Terjadi kesalahan dari provider.",
          );
          setMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId
                ? { ...m, status: "error", errorMessage: errText }
                : m,
            ),
          );
        } else if (sse.event === "done") {
          const status =
            payload.status === "stopped" || payload.status === "error"
              ? payload.status
              : "completed";
          setMessages((prev) =>
            prev.map((m) =>
              m.id === activeAssistantId ? { ...m, status } : m,
            ),
          );
        }
      }
    } catch (error) {
      if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
        finalStopped = true;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAssistantId ? { ...m, status: "stopped" } : m,
          ),
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAssistantId
              ? {
                  ...m,
                  status: "error",
                  errorMessage: "Koneksi ke server terputus saat streaming.",
                }
              : m,
          ),
        );
      }
    } finally {
      abortRef.current = null;
      setStreaming(false);
      if (finalStopped) {
        setTimeout(() => void refreshSidebarData(), 350);
      } else {
        void refreshSidebarData();
      }
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (streaming) return;
    const text = input.trim();
    if (!text) return;
    setInput("");
    void streamChat({ content: text });
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!streaming && input.trim()) {
        const text = input.trim();
        setInput("");
        void streamChat({ content: text });
      }
    }
  }

  function handleStop() {
    abortRef.current?.abort();
  }

  const headerTitleSlot = editingHeaderTitle ? (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <label htmlFor="header-title-input" className="sr-only">
        Edit judul percakapan
      </label>
      <input
        id="header-title-input"
        type="text"
        value={headerTitleDraft}
        autoFocus
        onChange={(e) => setHeaderTitleDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            void handleSaveHeaderTitle();
          } else if (e.key === "Escape") {
            setEditingHeaderTitle(false);
          }
        }}
        className="min-w-0 flex-1 rounded-md border border-border bg-card px-2 py-1 text-[14px] text-ink"
      />
      <button
        type="button"
        onClick={() => void handleSaveHeaderTitle()}
        aria-label="Simpan judul percakapan"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-accent text-card"
      >
        <Check className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => setEditingHeaderTitle(false)}
        aria-label="Batal edit judul"
        className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-border bg-card text-ink"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  ) : (
    <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        {activeProject ? (
          <Link
            href={`/projects/${activeProject.id}`}
            title={`Project: ${activeProject.name}`}
            className="shrink-0 text-accent hover:opacity-80"
          >
            <Folder className="h-4 w-4" aria-hidden="true" />
          </Link>
        ) : null}
        <span className="truncate text-[16px] font-medium text-ink">{title}</span>
        {conversationId ? (
          <button
            type="button"
            onClick={() => {
              setHeaderTitleDraft(title);
              setEditingHeaderTitle(true);
            }}
            aria-label="Ubah judul percakapan"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted hover:bg-card hover:text-ink"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {conversationId ? (
        <ShareMenu
          conversationId={conversationId}
          onCopyMarkdown={handleCopyConversationMarkdown}
        />
      ) : null}
    </div>
  );

  const selectedProvider = providers.find((p) => p.id === providerId) ?? null;

  const detailsPanel = (
    <div className="space-y-5 text-[14px]">
      <section className="space-y-3 border-b border-border-subtle pb-4">
        <div>
          <label
            htmlFor="details-project-select"
            className="block text-[12px] font-medium text-muted"
          >
            Project
          </label>
          <select
            id="details-project-select"
            value={projectId ?? ""}
            onChange={(e) => void handleAssignProject(e.target.value)}
            className="mt-1 h-8 w-full rounded-[8px] border border-border bg-card px-2 text-[12px] text-ink"
          >
            <option value="">Tanpa project</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {activeProject ? (
          <div className="space-y-2.5 text-[12px]">
            <div>
              <h3 className="text-muted">Description</h3>
              <p className="mt-0.5 leading-relaxed text-ink">
                {activeProject.description || "Belum ada deskripsi."}
              </p>
            </div>
            <div>
              <h3 className="text-muted">Status</h3>
              <p className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-ink">
                <span
                  className={`h-2 w-2 rounded-full ${
                    activeProject.status === "archived" ? "bg-muted" : "bg-success"
                  }`}
                  aria-hidden="true"
                />
                {PROJECT_STATUS_LABELS[activeProject.status]}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <h3 className="text-muted">Created</h3>
                <p className="mt-0.5 text-ink">
                  {new Date(activeProject.createdAt).toLocaleDateString("id-ID", {
                    dateStyle: "medium",
                  })}
                </p>
              </div>
              <div>
                <h3 className="text-muted">Last Update</h3>
                <p className="mt-0.5 text-ink">
                  {new Date(activeProject.updatedAt).toLocaleDateString("id-ID", {
                    dateStyle: "medium",
                  })}
                </p>
              </div>
            </div>
          </div>
        ) : (
          <dl className="space-y-1 text-[12px]">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Status</dt>
              <dd className="inline-flex items-center gap-1.5 text-ink">
                <span
                  className={`inline-block h-2 w-2 rounded-full ${streaming ? "bg-accent" : "bg-success"}`}
                  aria-hidden="true"
                />
                {streaming ? "Streaming" : "Siap"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Pesan</dt>
              <dd className="text-ink">{messages.length}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Provider</dt>
              <dd className="truncate text-ink">{selectedProvider?.name ?? "-"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Model</dt>
              <dd className="truncate text-ink">{model || "-"}</dd>
            </div>
            {summarizedCount > 0 ? (
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Dipadatkan</dt>
                <dd className="text-ink">{summarizedCount} pesan lama</dd>
              </div>
            ) : null}
          </dl>
        )}
      </section>

      <section className="space-y-2 border-b border-border-subtle pb-4">
        <h3 className="text-[12px] font-medium text-muted">Dokumen</h3>
        <DocumentPanel
          projectId={projectId}
          conversationId={conversationId}
          compact
        />
      </section>

      <section className="space-y-2 border-b border-border-subtle pb-4">
        <h3 className="text-[12px] font-medium text-muted">Skills</h3>
        {activeProject ? (
          <div className="space-y-2">
            {activeProject.skills.length === 0 ? (
              <p className="text-[12px] text-muted">Belum ada skill dipilih.</p>
            ) : (
              <ul className="space-y-1.5 text-[12px] text-ink">
                {activeProject.skills.map((skill) => (
                  <li key={skill.id} className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                    <span>{skill.name}</span>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              onClick={() => setShowSkillPicker((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{showSkillPicker ? "Tutup Skills" : "Add Skills"}</span>
            </button>

            {showSkillPicker ? (
              <div className="space-y-1.5 rounded-[10px] border border-border bg-card p-2.5">
                {availableSkills.map((skill) => {
                  const checked = activeProject.skills.some((s) => s.id === skill.id);
                  return (
                    <label
                      key={skill.id}
                      className="flex cursor-pointer items-center gap-2 text-[12px] text-ink"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => void handleToggleProjectSkill(skill.id)}
                        className="h-3.5 w-3.5 accent-accent"
                      />
                      <span>{skill.name}</span>
                    </label>
                  );
                })}
              </div>
            ) : null}
          </div>
        ) : (
          <p className="text-[12px] leading-relaxed text-muted">
            Kaitkan chat ke sebuah project di atas untuk menambahkan Skills.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-[12px] font-medium text-muted">Sistem</h3>
        <HealthBadge />
      </section>
    </div>
  );

  const composer = (
    <form onSubmit={handleFormSubmit} className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="chat-provider-select" className="sr-only">
          Pilih provider
        </label>
        <select
          id="chat-provider-select"
          value={providerId}
          disabled={providers.length === 0 || streaming}
          onChange={(e) => void handleProviderChange(e.target.value)}
          className="h-8 rounded-full border border-border bg-card px-3 text-[12px] font-medium text-ink disabled:opacity-60"
        >
          {providers.length === 0 ? (
            <option value="">Belum ada provider</option>
          ) : (
            providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))
          )}
        </select>

        <div className="flex items-center gap-1">
          <label htmlFor="chat-model-input" className="sr-only">
            Model LLM
          </label>
          <input
            id="chat-model-input"
            list="hoshi-model-options"
            type="text"
            value={model}
            disabled={providers.length === 0 || streaming}
            onChange={(e) => setModel(e.target.value)}
            placeholder="Ketik / pilih model"
            className="h-8 w-[180px] rounded-full border border-border bg-card px-3 text-[12px] text-ink placeholder:text-muted/80 disabled:opacity-60 sm:w-[220px]"
          />
          <datalist id="hoshi-model-options">
            {availableModels.map((m) => (
              <option key={m} value={m} />
            ))}
          </datalist>
          {providerId ? (
            <button
              type="button"
              onClick={() => void handleFetchModels()}
              disabled={loadingModels || streaming}
              aria-label="Muat daftar model"
              title="Muat daftar model dari provider"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-ink hover:bg-border-subtle disabled:opacity-60"
            >
              {loadingModels ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>
          ) : null}
        </div>
      </div>

      {errorBanner ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-1.5 text-[12px] text-danger"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{errorBanner}</span>
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        <label htmlFor="chat-composer-input" className="sr-only">
          Tulis pesan
        </label>
        <textarea
          id="chat-composer-input"
          rows={1}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleComposerKeyDown}
          disabled={providers.length === 0}
          placeholder={
            providers.length === 0
              ? "Tambahkan provider di Settings terlebih dahulu."
              : "Tulis pesan…"
          }
          className="max-h-40 min-h-[42px] flex-1 resize-y rounded-[10px] border border-border bg-card px-3 py-2 text-[14px] text-ink placeholder:text-muted/80 disabled:cursor-not-allowed disabled:opacity-70"
        />

        {streaming ? (
          <button
            type="button"
            onClick={handleStop}
            aria-label="Hentikan respons"
            className="inline-flex h-[42px] shrink-0 items-center gap-1.5 rounded-[10px] bg-ink px-3.5 text-[14px] font-semibold text-card transition-opacity hover:opacity-90"
          >
            <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
            <span>Stop</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim() || providers.length === 0}
            aria-label="Kirim pesan"
            className="inline-flex h-[42px] w-[42px] shrink-0 items-center justify-center rounded-[10px] bg-accent text-card transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
    </form>
  );

  const usageLabel = `${usage.monthTokens.toLocaleString("id-ID")} token`;

  return (
    <AppShell
      title={title}
      headerTitleSlot={headerTitleSlot}
      details={detailsPanel}
      composer={composer}
      usagePercent={usage.percent}
      usageLabel={usageLabel}
      conversations={conversations}
      activeConversationId={conversationId}
      onConversationsChange={setConversations}
      onActiveTitleChange={setTitle}
    >
      <div className="mx-auto flex max-w-[780px] flex-col gap-4">
        {messages.length === 0 ? (
          <article className="mt-4 rounded-[14px] border border-border-subtle bg-card p-5 md:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <HoshiLogo variant="light" />
              <HealthBadge />
            </div>

            {providers.length === 0 ? (
              <>
                <h1 className="text-[20px] font-semibold text-ink">
                  Tambahkan Provider LLM Terlebih Dahulu
                </h1>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">
                  Belum ada provider yang tersimpan. Tambahkan OpenAI, OpenRouter,
                  Groq, DeepSeek, Ollama, LM Studio, Anthropic, atau Gemini melalui
                  halaman Settings.
                </p>
                <div className="mt-4">
                  <Link
                    href="/settings"
                    className="inline-flex items-center rounded-[10px] bg-accent px-4 py-2 text-[14px] font-semibold text-card transition-opacity hover:opacity-90"
                  >
                    Buka Settings Provider
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h1 className="text-[20px] font-semibold text-ink">
                  {activeProject
                    ? `Chat Baru · ${activeProject.name}`
                    : "Mulai Percakapan Baru"}
                </h1>
                <p className="mt-2 text-[14px] leading-relaxed text-muted">
                  Mendukung streaming bertahap, Markdown (tabel, blok kode berwarna
                  dengan tombol salin), rumus matematika KaTeX, serta tombol Stop,
                  Ulangi, dan Edit pesan.
                </p>
              </>
            )}
          </article>
        ) : (
          messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              isStreaming={streaming}
              onEditSubmit={(id, newContent) =>
                void streamChat({ content: newContent, editMessageId: id })
              }
              onRegenerate={(id) =>
                void streamChat({ regenerateMessageId: id })
              }
            />
          ))
        )}
        <div ref={endRef} />
      </div>
    </AppShell>
  );
}
