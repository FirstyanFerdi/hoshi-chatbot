"use client";

import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  Columns2,
  Check,
  Folder,
  Lightbulb,
  Loader2,
  Mic,
  MicOff,
  Paperclip,
  Pencil,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Square,
  X,
} from "lucide-react";
import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { DocumentPanel } from "@/components/documents/DocumentPanel";
import { AppShell } from "@/components/layout/AppShell";
import { HealthBadge } from "@/components/layout/HealthBadge";
import { HoshiLogo } from "@/components/layout/HoshiLogo";
import { formatConversationToMarkdown } from "@/lib/export-markdown";
import { parseSseStream } from "@/lib/sse";
import type { ConversationMode } from "@/lib/validators/chat";
import { PROJECT_STATUS_LABELS } from "@/lib/validators/project";
import type { AttachmentDTO } from "@/server/services/attachments";
import type {
  ConversationSummary,
  MessageDTO,
} from "@/server/services/conversations";
import { MODE_LIST } from "@/server/services/modes";
import type {
  ProjectDetail,
  ProjectSummary,
  SkillSummary,
} from "@/server/services/projects";
import type { ProviderPublic } from "@/server/services/providers";
import type { UsageSummary } from "@/server/services/usage";
import { MessageBubble, type ChatMessageItem } from "./MessageBubble";
import { ShareMenu } from "./ShareMenu";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

type RenderBlock =
  | { kind: "single"; message: ChatMessageItem }
  | {
      kind: "compare";
      groupId: string;
      a?: ChatMessageItem;
      b?: ChatMessageItem;
    };

function groupMessagesForRender(messages: ChatMessageItem[]): RenderBlock[] {
  const blocks: RenderBlock[] = [];
  for (let i = 0; i < messages.length; i++) {
    const msg = messages[i]!;
    if (msg.role === "assistant" && msg.compareGroupId) {
      const groupId = msg.compareGroupId;
      let a: ChatMessageItem | undefined =
        msg.compareSlot === "a" ? msg : undefined;
      let b: ChatMessageItem | undefined =
        msg.compareSlot === "b" ? msg : undefined;
      while (
        i + 1 < messages.length &&
        messages[i + 1]!.role === "assistant" &&
        messages[i + 1]!.compareGroupId === groupId
      ) {
        i += 1;
        const next = messages[i]!;
        if (next.compareSlot === "a") a = next;
        else if (next.compareSlot === "b") b = next;
        else if (!a) a = next;
        else b = next;
      }
      blocks.push({ kind: "compare", groupId, a, b });
    } else {
      blocks.push({ kind: "single", message: msg });
    }
  }
  return blocks;
}

function applyAgentEventToMessage(
  msg: ChatMessageItem,
  eventName: string,
  payload: Record<string, unknown>,
  targetAssistantId: string,
): ChatMessageItem {
  if (msg.id !== targetAssistantId) return msg;

  if (eventName === "delta") {
    const text = String(payload.text ?? "");
    return { ...msg, content: msg.content + text };
  }
  if (eventName === "reasoning") {
    const text = String(payload.text ?? "");
    return { ...msg, reasoning: (msg.reasoning ?? "") + text };
  }
  if (eventName === "sources") {
    const sources = Array.isArray(payload.sources)
      ? (payload.sources as MessageDTO["sources"])
      : null;
    return sources ? { ...msg, sources } : msg;
  }
  if (eventName === "tool_start") {
    const startedInput =
      payload.input && typeof payload.input === "object"
        ? (payload.input as Record<string, unknown>)
        : null;
    const startedTrace = {
      id: `start-${String(payload.toolCallId ?? Date.now())}`,
      messageId: targetAssistantId,
      step: typeof payload.step === "number" ? payload.step : 1,
      kind: "tool_call" as const,
      name: String(payload.name ?? "tool"),
      input: startedInput,
      output: null,
      durationMs: null,
      createdAt: new Date().toISOString(),
    };
    return { ...msg, traces: [...(msg.traces ?? []), startedTrace] };
  }
  if (eventName === "tool_result") {
    const startId = `start-${String(payload.toolCallId ?? "")}`;
    const matchedStart = (msg.traces ?? []).find((t) => t.id === startId);
    const newTrace = {
      id: `${targetAssistantId}-${String(payload.toolCallId ?? Date.now())}-${String(payload.step ?? 0)}`,
      messageId: targetAssistantId,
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
    return { ...msg, traces: [...(msg.traces ?? []), newTrace] };
  }
  if (eventName === "status") {
    const statusTrace = {
      id: `status-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      messageId: targetAssistantId,
      step: typeof payload.step === "number" ? payload.step : 0,
      kind: "status" as const,
      name: String(payload.name ?? "status"),
      input: null,
      output: { message: String(payload.message ?? "") },
      durationMs: null,
      createdAt: new Date().toISOString(),
    };
    return { ...msg, traces: [...(msg.traces ?? []), statusTrace] };
  }
  if (eventName === "usage") {
    return {
      ...msg,
      inputTokens:
        typeof payload.inputTokens === "number"
          ? payload.inputTokens
          : msg.inputTokens,
      outputTokens:
        typeof payload.outputTokens === "number"
          ? payload.outputTokens
          : msg.outputTokens,
      latencyMs:
        typeof payload.latencyMs === "number"
          ? payload.latencyMs
          : msg.latencyMs,
    };
  }
  if (eventName === "error") {
    const errText = String(
      payload.message ?? "Terjadi kesalahan dari provider.",
    );
    return { ...msg, status: "error", errorMessage: errText };
  }
  if (eventName === "done") {
    const status =
      payload.status === "stopped" || payload.status === "error"
        ? payload.status
        : "completed";
    return { ...msg, status };
  }
  return msg;
}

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
  const [mode, setMode] = useState<ConversationMode>(
    initialConversation?.mode ?? "umum",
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

  // Compare mode (slot B)
  const [compareMode, setCompareMode] = useState(false);
  const secondDefaultProvider = providers[1] ?? defaultProvider;
  const [compareProviderIdB, setCompareProviderIdB] = useState<string>(
    secondDefaultProvider?.id ?? "",
  );
  const [compareModelB, setCompareModelB] = useState<string>(
    secondDefaultProvider?.defaultModel ?? "",
  );

  // Lampiran gambar (vision)
  const [pendingAttachments, setPendingAttachments] = useState<AttachmentDTO[]>(
    [],
  );
  const [uploadingImage, setUploadingImage] = useState(false);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  // Input suara (Web Speech API)
  const [speechSupported, setSpeechSupported] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const activeProject = projectId
    ? projects.find((p) => p.id === projectId) ?? null
    : null;

  const selectedProvider = providers.find((p) => p.id === providerId) ?? null;
  const selectedProviderB =
    providers.find((p) => p.id === compareProviderIdB) ?? null;

  const visionBlocked =
    pendingAttachments.length > 0 &&
    (selectedProvider?.supportsVision !== true ||
      (compareMode && selectedProviderB?.supportsVision !== true));

  const quotaExceeded =
    usage.todayTokens >= usage.dailyTokenLimit ||
    usage.monthTokens >= usage.monthlyTokenLimit;
  const quotaWarning =
    !quotaExceeded &&
    (usage.todayTokens >= usage.dailyTokenLimit * 0.8 ||
      usage.monthTokens >= usage.monthlyTokenLimit * 0.8);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSpeechSupported(getSpeechRecognitionCtor() !== null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (streaming || messages.length > initialMessages.length) {
      endRef.current?.scrollIntoView({ behavior: streaming ? "auto" : "smooth" });
    }
  }, [messages.length, streaming, initialMessages.length]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      recognitionRef.current?.stop();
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

  async function handleModeChange(nextMode: ConversationMode) {
    setMode(nextMode);
    if (!conversationId) return;
    try {
      const res = await fetch(`/api/conversations/${conversationId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode: nextMode }),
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
      setErrorBanner("Gagal menyimpan mode percakapan.");
    }
  }

  async function handleImageUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    setUploadingImage(true);
    setErrorBanner(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/attachments", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as {
        data?: AttachmentDTO;
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setErrorBanner(
          json.error?.message ?? "Gagal mengunggah lampiran gambar.",
        );
        return;
      }
      setPendingAttachments((prev) => [...prev, json.data!]);
    } catch {
      setErrorBanner("Gagal menghubungi server saat mengunggah gambar.");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleRemoveAttachment(id: string) {
    setPendingAttachments((prev) => prev.filter((item) => item.id !== id));
    await fetch(`/api/attachments/${id}`, { method: "DELETE" }).catch(
      () => undefined,
    );
  }

  function handleToggleVoice() {
    if (isRecording) {
      recognitionRef.current?.stop();
      setIsRecording(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    setErrorBanner(null);
    const recognition = new Ctor();
    recognition.lang = "id-ID";
    recognition.interimResults = false;
    recognition.continuous = false;

    recognition.onresult = (event) => {
      let transcript = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res?.isFinal && res[0]?.transcript) {
          transcript += `${res[0].transcript} `;
        }
      }
      const trimmed = transcript.trim();
      if (trimmed) {
        setInput((prev) => (prev.trim() ? `${prev.trim()} ${trimmed}` : trimmed));
      }
    };

    recognition.onerror = (event) => {
      setIsRecording(false);
      setErrorBanner(
        event.error === "not-allowed"
          ? "Izin mikrofon ditolak browser. Aktifkan izin mikrofon untuk memakai input suara."
          : "Input suara gagal memproses audio.",
      );
    };

    recognition.onend = () => {
      setIsRecording(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsRecording(true);
    } catch {
      setIsRecording(false);
      setErrorBanner("Tidak dapat memulai perekaman suara.");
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
        mode,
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

  function handleCompareProviderBChange(nextId: string) {
    setCompareProviderIdB(nextId);
    const found = providers.find((p) => p.id === nextId);
    setCompareModelB(found?.defaultModel ?? "");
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

  async function streamCompareChat(content: string) {
    if (!providerId || !model.trim() || !compareProviderIdB || !compareModelB.trim()) {
      setErrorBanner("Pilih provider dan model untuk Model A serta Model B.");
      return;
    }
    if (visionBlocked) {
      setErrorBanner(
        "Salah satu provider/model perbandingan tidak mendukung pembacaan gambar. Hapus lampiran atau pilih model vision.",
      );
      return;
    }

    const attachmentsToSend = [...pendingAttachments];
    setPendingAttachments([]);
    setErrorBanner(null);
    setStreaming(true);

    const tempUserId = `temp-user-${Date.now()}`;
    const tempGroupId = `temp-cmp-${Date.now()}`;
    const tempAId = `temp-a-${Date.now()}`;
    const tempBId = `temp-b-${Date.now()}`;
    const nowIso = new Date().toISOString();

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        conversationId: conversationId ?? "",
        role: "user",
        content,
        status: "completed",
        providerId: null,
        model: null,
        compareGroupId: null,
        compareSlot: null,
        sources: null,
        attachments: attachmentsToSend,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: tempAId,
        conversationId: conversationId ?? "",
        role: "assistant",
        content: "",
        status: "streaming",
        providerId,
        model: model.trim(),
        compareGroupId: tempGroupId,
        compareSlot: "a",
        sources: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: tempBId,
        conversationId: conversationId ?? "",
        role: "assistant",
        content: "",
        status: "streaming",
        providerId: compareProviderIdB,
        model: compareModelB.trim(),
        compareGroupId: tempGroupId,
        compareSlot: "b",
        sources: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ]);

    const controller = new AbortController();
    abortRef.current = controller;
    let activeAId = tempAId;
    let activeBId = tempBId;
    let finalStopped = false;

    try {
      const res = await fetch("/api/chat/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          conversationId: conversationId ?? undefined,
          projectId: conversationId ? undefined : projectId,
          content,
          mode,
          attachmentIds: attachmentsToSend.map((a) => a.id),
          timezone:
            typeof Intl !== "undefined"
              ? Intl.DateTimeFormat().resolvedOptions().timeZone
              : undefined,
          slotA: { providerId, model: model.trim() },
          slotB: {
            providerId: compareProviderIdB,
            model: compareModelB.trim(),
          },
        }),
      });

      if (!res.ok || !res.body) {
        const json = (await res.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        const msg =
          json.error?.message ?? "Gagal memulai perbandingan model.";
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAId || m.id === activeBId
              ? { ...m, status: "error", errorMessage: msg }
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
          const realGroupId = String(payload.compareGroupId ?? tempGroupId);
          const slots = payload.slots as {
            a?: { assistantMessageId?: string };
            b?: { assistantMessageId?: string };
          };
          const realAId = slots?.a?.assistantMessageId ?? tempAId;
          const realBId = slots?.b?.assistantMessageId ?? tempBId;
          const sumCount =
            typeof payload.summarizedCount === "number"
              ? payload.summarizedCount
              : 0;

          activeAId = realAId;
          activeBId = realBId;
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
              if (m.id === tempAId) {
                return {
                  ...m,
                  id: realAId,
                  conversationId: realConvId,
                  compareGroupId: realGroupId,
                };
              }
              if (m.id === tempBId) {
                return {
                  ...m,
                  id: realBId,
                  conversationId: realConvId,
                  compareGroupId: realGroupId,
                };
              }
              return m;
            }),
          );
        } else if (sse.event && sse.event !== "compare_done") {
          const eventName = sse.event;
          const slot = payload.slot === "b" ? "b" : "a";
          const targetId = slot === "b" ? activeBId : activeAId;
          setMessages((prev) =>
            prev.map((m) =>
              applyAgentEventToMessage(m, eventName, payload, targetId),
            ),
          );
        }
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof Error && error.name === "AbortError")
      ) {
        finalStopped = true;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAId || m.id === activeBId
              ? { ...m, status: "stopped" }
              : m,
          ),
        );
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === activeAId || m.id === activeBId
              ? {
                  ...m,
                  status: "error",
                  errorMessage: "Koneksi terputus saat membandingkan model.",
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

  async function streamChat(params: {
    content?: string;
    editMessageId?: string;
    regenerateMessageId?: string;
  }) {
    if (!providerId) {
      setErrorBanner(
        "Tambahkan dan pilih provider LLM terlebih dahulu di Settings.",
      );
      return;
    }
    if (!model.trim()) {
      setErrorBanner("Pilih atau ketik nama model terlebih dahulu.");
      return;
    }
    if (
      !params.editMessageId &&
      !params.regenerateMessageId &&
      pendingAttachments.length > 0 &&
      selectedProvider?.supportsVision !== true
    ) {
      setErrorBanner(
        "Provider/model yang dipilih tidak mendukung pembacaan gambar. Aktifkan 'Dukung Vision' pada provider di Settings atau hapus lampiran gambar.",
      );
      return;
    }

    const attachmentsToSend =
      params.editMessageId || params.regenerateMessageId
        ? []
        : [...pendingAttachments];
    if (attachmentsToSend.length > 0) {
      setPendingAttachments([]);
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
          attachments: attachmentsToSend,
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
          mode,
          attachmentIds: attachmentsToSend.map((a) => a.id),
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
          const realAssistantId = String(
            payload.assistantMessageId ?? tempAssistantId,
          );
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
                return {
                  ...m,
                  id: realAssistantId,
                  conversationId: realConvId,
                };
              }
              return m;
            }),
          );
        } else if (sse.event) {
          const eventName = sse.event;
          setMessages((prev) =>
            prev.map((m) =>
              applyAgentEventToMessage(m, eventName, payload, activeAssistantId),
            ),
          );
        }
      }
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error instanceof Error && error.name === "AbortError")
      ) {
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

  function submitComposer() {
    if (streaming) return;
    const text = input.trim();
    if (!text) return;
    if (visionBlocked) {
      setErrorBanner(
        "Provider/model yang dipilih tidak mendukung pembacaan gambar. Hapus lampiran atau pilih provider dengan dukungan vision.",
      );
      return;
    }
    setInput("");
    if (compareMode) {
      void streamCompareChat(text);
    } else {
      void streamChat({ content: text });
    }
  }

  function handleFormSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitComposer();
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitComposer();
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
                    activeProject.status === "archived"
                      ? "bg-muted"
                      : "bg-success"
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
              <dd className="truncate text-ink">
                {selectedProvider?.name ?? "-"}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Model</dt>
              <dd className="truncate text-ink">{model || "-"}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Mode</dt>
              <dd className="capitalize text-ink">{mode}</dd>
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
        <div className="flex items-center justify-between">
          <h3 className="text-[12px] font-medium text-muted">Skills</h3>
          <Link
            href="/settings#skills"
            className="text-[11px] font-medium text-accent hover:underline"
          >
            Kelola
          </Link>
        </div>
        {activeProject ? (
          <div className="space-y-2">
            {activeProject.skills.length === 0 ? (
              <p className="text-[12px] text-muted">Belum ada skill dipilih.</p>
            ) : (
              <ul className="space-y-1.5 text-[12px] text-ink">
                {activeProject.skills.map((skill) => (
                  <li key={skill.id} className="flex items-center gap-2">
                    <Sparkles
                      className="h-3.5 w-3.5 shrink-0 text-accent"
                      aria-hidden="true"
                    />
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
                  const checked = activeProject.skills.some(
                    (s) => s.id === skill.id,
                  );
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
        {/* Mode chip selaras referensi */}
        <div className="relative inline-flex items-center">
          <Lightbulb
            className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-accent"
            aria-hidden="true"
          />
          <label htmlFor="chat-mode-select" className="sr-only">
            Pilih mode percakapan
          </label>
          <select
            id="chat-mode-select"
            value={mode}
            disabled={streaming}
            onChange={(e) =>
              void handleModeChange(e.target.value as ConversationMode)
            }
            className="h-8 rounded-full border border-border bg-card pl-7 pr-3 text-[12px] font-medium text-ink disabled:opacity-60"
          >
            {MODE_LIST.map((item) => (
              <option key={item.value} value={item.value}>
                {item.chipLabel}
              </option>
            ))}
          </select>
        </div>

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
            className="h-8 w-[160px] rounded-full border border-border bg-card px-3 text-[12px] text-ink placeholder:text-muted/80 disabled:opacity-60 sm:w-[200px]"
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

        {providers.length > 0 ? (
          <button
            type="button"
            disabled={streaming}
            aria-pressed={compareMode}
            onClick={() => setCompareMode((prev) => !prev)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors disabled:opacity-60 ${
              compareMode
                ? "border-accent bg-accent/15 text-ink"
                : "border-border bg-card text-ink hover:bg-border-subtle"
            }`}
          >
            <Columns2
              className={`h-3.5 w-3.5 ${compareMode ? "text-accent" : "text-muted"}`}
              aria-hidden="true"
            />
            <span>Bandingkan</span>
          </button>
        ) : null}
      </div>

      {compareMode ? (
        <div className="flex flex-wrap items-center gap-2 rounded-[10px] border border-border-subtle bg-card/80 px-3 py-2 text-[12px]">
          <span className="font-semibold text-accent">Model B:</span>
          <label htmlFor="compare-provider-b" className="sr-only">
            Pilih provider Model B
          </label>
          <select
            id="compare-provider-b"
            value={compareProviderIdB}
            disabled={streaming}
            onChange={(e) => handleCompareProviderBChange(e.target.value)}
            className="h-7 rounded-full border border-border bg-card px-2.5 text-[12px] text-ink"
          >
            {providers.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <label htmlFor="compare-model-b" className="sr-only">
            Model LLM B
          </label>
          <input
            id="compare-model-b"
            type="text"
            value={compareModelB}
            disabled={streaming}
            onChange={(e) => setCompareModelB(e.target.value)}
            placeholder="Ketik nama Model B"
            className="h-7 w-[180px] rounded-full border border-border bg-card px-2.5 text-[12px] text-ink"
          />
        </div>
      ) : null}

      {quotaExceeded || quotaWarning ? (
        <div
          role={quotaExceeded ? "alert" : "status"}
          className={`flex items-center gap-2 rounded-[10px] border px-3 py-1.5 text-[12px] ${
            quotaExceeded
              ? "border-danger/30 bg-danger/10 text-danger"
              : "border-warning/40 bg-warning/10 text-ink"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            {quotaExceeded
              ? "Batas kuota token harian/bulanan terlampaui."
              : "Pemakaian kuota token sudah melewati 80%."}{" "}
            <Link href="/profile" className="font-semibold underline">
              Atur kuota
            </Link>
          </span>
        </div>
      ) : null}

      {pendingAttachments.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {pendingAttachments.map((att) => (
            <div
              key={att.id}
              className="relative flex items-center gap-2 rounded-[10px] border border-border bg-card p-1.5 pr-7 text-[11px] text-ink"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={att.url}
                alt={att.filename}
                className="h-9 w-9 rounded-[6px] object-cover"
              />
              <span className="max-w-[120px] truncate">{att.filename}</span>
              <button
                type="button"
                onClick={() => void handleRemoveAttachment(att.id)}
                aria-label={`Hapus lampiran ${att.filename}`}
                className="absolute right-1 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full bg-surface text-muted hover:text-danger"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {visionBlocked ? (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[10px] border border-warning/40 bg-warning/10 px-3 py-1.5 text-[12px] text-ink"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
          <span>
            Provider yang dipilih tidak mendukung pembacaan gambar (vision).
            Pilih model dengan dukungan vision di Settings atau hapus lampiran.
          </span>
        </div>
      ) : null}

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
        <input
          ref={imageInputRef}
          type="file"
          accept="image/jpeg,image/png"
          className="sr-only"
          aria-label="Pilih file gambar JPG atau PNG"
          onChange={(e) => void handleImageUpload(e)}
        />
        <button
          type="button"
          onClick={() => imageInputRef.current?.click()}
          disabled={providers.length === 0 || streaming || uploadingImage}
          aria-label="Lampirkan gambar"
          title="Lampirkan gambar (JPG/PNG, maks 5 MB)"
          className="inline-flex h-[42px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border border-border bg-card text-ink hover:bg-border-subtle disabled:opacity-50"
        >
          {uploadingImage ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Paperclip className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        {speechSupported ? (
          <button
            type="button"
            onClick={handleToggleVoice}
            disabled={providers.length === 0 || streaming}
            aria-label={isRecording ? "Hentikan input suara" : "Mulai input suara"}
            aria-pressed={isRecording}
            title="Input suara Bahasa Indonesia"
            className={`inline-flex h-[42px] w-[38px] shrink-0 items-center justify-center rounded-[10px] border transition-colors disabled:opacity-50 ${
              isRecording
                ? "border-danger bg-danger/15 text-danger"
                : "border-border bg-card text-ink hover:bg-border-subtle"
            }`}
          >
            {isRecording ? (
              <MicOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Mic className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        ) : null}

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
              : isRecording
                ? "Mendengarkan suara…"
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
            disabled={!input.trim() || providers.length === 0 || visionBlocked}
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
  const renderBlocks = groupMessagesForRender(messages);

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
      <div className="mx-auto flex max-w-[920px] flex-col gap-4">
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
                  Mendukung mode Umum/Research/Tutor/Coding, diagram Mermaid,
                  lampiran gambar (untuk model vision), perbandingan dua model
                  berdampingan, RAG dengan sitasi, serta agent tools.
                </p>
              </>
            )}
          </article>
        ) : (
          renderBlocks.map((block) => {
            if (block.kind === "compare") {
              return (
                <div
                  key={block.groupId}
                  data-testid="compare-grid"
                  className="grid grid-cols-1 gap-3 lg:grid-cols-2"
                >
                  {block.a ? (
                    <MessageBubble message={block.a} isStreaming={streaming} />
                  ) : null}
                  {block.b ? (
                    <MessageBubble message={block.b} isStreaming={streaming} />
                  ) : null}
                </div>
              );
            }
            const message = block.message;
            return (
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
            );
          })
        )}
        <div ref={endRef} />
      </div>
    </AppShell>
  );
}
