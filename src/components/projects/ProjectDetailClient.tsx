"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Folder,
  Loader2,
  MessageSquare,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import { AppShell } from "@/components/layout/AppShell";
import {
  PROJECT_STATUS_LABELS,
  type ProjectStatus,
} from "@/lib/validators/project";
import type { ConversationSummary } from "@/server/services/conversations";
import type { ProjectDetail, SkillSummary } from "@/server/services/projects";
import type { UsageSummary } from "@/server/services/usage";

interface ProjectDetailClientProps {
  initialProject: ProjectDetail;
  allConversations: ConversationSummary[];
  availableSkills: SkillSummary[];
  usage: UsageSummary;
}

export function ProjectDetailClient({
  initialProject,
  allConversations,
  availableSkills,
  usage,
}: ProjectDetailClientProps) {
  const router = useRouter();
  const [project, setProject] = useState<ProjectDetail>(initialProject);
  const [conversations, setConversations] =
    useState<ConversationSummary[]>(allConversations);

  const [name, setName] = useState(initialProject.name);
  const [description, setDescription] = useState(initialProject.description);
  const [status, setStatus] = useState<ProjectStatus>(initialProject.status);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);
  const [assignConvId, setAssignConvId] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const unassignedConversations = conversations.filter(
    (c) => c.projectId !== project.id,
  );

  async function refreshProject() {
    const [pRes, cRes] = await Promise.all([
      fetch(`/api/projects/${project.id}`, { cache: "no-store" }),
      fetch("/api/conversations", { cache: "no-store" }),
    ]);
    if (pRes.ok) {
      const json = (await pRes.json()) as { data?: ProjectDetail };
      if (json.data) setProject(json.data);
    }
    if (cRes.ok) {
      const json = (await cRes.json()) as { data?: ConversationSummary[] };
      if (json.data) setConversations(json.data);
    }
  }

  async function handleSaveMeta(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/projects/${project.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          status,
        }),
      });
      const json = (await res.json()) as {
        data?: ProjectDetail;
        error?: { message?: string };
      };
      if (!res.ok) {
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menyimpan perubahan.",
        });
        return;
      }
      if (json.data) setProject(json.data);
      setFeedback({ kind: "ok", message: "Detail project disimpan." });
    } catch {
      setFeedback({ kind: "error", message: "Gagal menghubungi server." });
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleSkill(skillId: string) {
    const currentIds = project.skills.map((s) => s.id);
    const nextIds = currentIds.includes(skillId)
      ? currentIds.filter((id) => id !== skillId)
      : [...currentIds, skillId];

    const res = await fetch(`/api/projects/${project.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ skillIds: nextIds }),
    });
    if (res.ok) {
      const json = (await res.json()) as { data?: ProjectDetail };
      if (json.data) setProject(json.data);
    }
  }

  async function handleAssignConversation() {
    if (!assignConvId) return;
    const res = await fetch(`/api/conversations/${assignConvId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: project.id }),
    });
    if (res.ok) {
      setAssignConvId("");
      await refreshProject();
    }
  }

  async function handleRemoveConversation(convId: string) {
    const res = await fetch(`/api/conversations/${convId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: null }),
    });
    if (res.ok) {
      await refreshProject();
    }
  }

  async function handleDeleteProject() {
    const res = await fetch(`/api/projects/${project.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/projects");
    }
  }

  const detailsPanel = (
    <div className="space-y-5 text-[14px]">
      <section className="space-y-3 border-b border-border-subtle pb-4">
        <div>
          <h3 className="text-[12px] font-medium text-muted">Project</h3>
          <p className="mt-0.5 font-medium text-ink">{project.name}</p>
        </div>
        <div>
          <h3 className="text-[12px] font-medium text-muted">Description</h3>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink">
            {project.description || "Belum ada deskripsi."}
          </p>
        </div>
        <div>
          <h3 className="text-[12px] font-medium text-muted">Status</h3>
          <p className="mt-0.5 inline-flex items-center gap-2 text-[13px] font-medium text-ink">
            <span
              className={`h-2 w-2 rounded-full ${
                project.status === "archived" ? "bg-muted" : "bg-success"
              }`}
              aria-hidden="true"
            />
            {PROJECT_STATUS_LABELS[project.status]}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-2 text-[12px]">
          <div>
            <h3 className="text-muted">Created</h3>
            <p className="mt-0.5 text-ink">
              {new Date(project.createdAt).toLocaleDateString("id-ID", {
                dateStyle: "medium",
              })}
            </p>
          </div>
          <div>
            <h3 className="text-muted">Last Update</h3>
            <p className="mt-0.5 text-ink">
              {new Date(project.updatedAt).toLocaleDateString("id-ID", {
                dateStyle: "medium",
              })}
            </p>
          </div>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="text-[12px] font-medium text-muted">Skills</h3>
        {project.skills.length === 0 ? (
          <p className="text-[12px] text-muted">Belum ada skill dipilih.</p>
        ) : (
          <ul className="space-y-1.5 text-[12px] text-ink">
            {project.skills.map((skill) => (
              <li key={skill.id} className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>{skill.name}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );

  return (
    <AppShell
      title={project.name}
      headerTitleSlot={
        <div className="flex min-w-0 items-center gap-2">
          <Folder className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <span className="truncate text-[16px] font-medium text-ink">
            {project.name}
          </span>
        </div>
      }
      details={detailsPanel}
      conversations={conversations}
      onConversationsChange={setConversations}
      usagePercent={usage.percent}
      usageLabel={`${usage.monthTokens.toLocaleString("id-ID")} token`}
    >
      <div className="mx-auto max-w-[820px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/projects"
            className="text-[12px] font-medium text-muted hover:text-ink"
          >
            ← Semua Projects
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href={`/?projectId=${project.id}`}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-accent px-3.5 py-2 text-[14px] font-semibold text-card hover:opacity-90"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Chat di Project ini</span>
            </Link>
            {confirmDelete ? (
              <div className="inline-flex items-center gap-1.5 rounded-[10px] border border-danger/40 bg-danger/10 px-2.5 py-1.5">
                <span className="text-[12px] font-medium text-danger">Hapus project?</span>
                <button
                  type="button"
                  onClick={() => void handleDeleteProject()}
                  className="rounded bg-danger px-2 py-0.5 text-[12px] font-semibold text-card"
                >
                  Ya
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="rounded border border-border bg-card px-2 py-0.5 text-[12px] text-ink"
                >
                  Batal
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Hapus project"
                className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-border bg-card text-danger hover:bg-danger/10"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h2 className="text-[16px] font-semibold text-ink">Informasi Project</h2>
          <form onSubmit={handleSaveMeta} className="mt-4 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="detail-project-name" className="block text-[12px] font-medium text-ink">
                  Nama
                </label>
                <input
                  id="detail-project-name"
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink"
                />
              </div>
              <div>
                <label htmlFor="detail-project-status" className="block text-[12px] font-medium text-ink">
                  Status
                </label>
                <select
                  id="detail-project-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                  className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink"
                >
                  <option value="in_progress">In Progress</option>
                  <option value="active">Aktif</option>
                  <option value="completed">Selesai</option>
                  <option value="archived">Diarsipkan</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="detail-project-desc" className="block text-[12px] font-medium text-ink">
                Deskripsi
              </label>
              <textarea
                id="detail-project-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink"
              />
            </div>

            {feedback ? (
              <div
                role={feedback.kind === "error" ? "alert" : "status"}
                className={`flex items-center gap-2 rounded-[10px] border px-3 py-2 text-[12px] ${
                  feedback.kind === "error"
                    ? "border-danger/30 bg-danger/10 text-danger"
                    : "border-success/30 bg-success/10 text-ink"
                }`}
              >
                {feedback.kind === "error" ? (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" aria-hidden="true" />
                )}
                <span>{feedback.message}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-[10px] bg-accent px-4 py-2 text-[14px] font-semibold text-card hover:opacity-90 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              <span>Simpan Perubahan</span>
            </button>
          </form>
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h2 className="text-[16px] font-semibold text-ink">Skills Project</h2>
          <p className="mt-1 text-[12px] text-muted">
            Pilih skill yang aktif untuk project ini.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {availableSkills.map((skill) => {
              const active = project.skills.some((s) => s.id === skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => void handleToggleSkill(skill.id)}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] transition-colors ${
                    active
                      ? "border-accent bg-accent/15 font-medium text-ink"
                      : "border-border bg-surface text-ink hover:border-accent"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                  <span>{skill.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-[16px] font-semibold text-ink">
              Percakapan ({project.conversations.length})
            </h2>
            {unassignedConversations.length > 0 ? (
              <div className="flex items-center gap-2">
                <label htmlFor="assign-conv-select" className="sr-only">
                  Masukkan percakapan yang ada
                </label>
                <select
                  id="assign-conv-select"
                  value={assignConvId}
                  onChange={(e) => setAssignConvId(e.target.value)}
                  className="h-8 rounded-[8px] border border-border bg-surface px-2 text-[12px] text-ink"
                >
                  <option value="">Kaitkan chat…</option>
                  {unassignedConversations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={!assignConvId}
                  onClick={() => void handleAssignConversation()}
                  className="h-8 rounded-[8px] border border-border bg-surface px-3 text-[12px] font-medium text-ink hover:bg-border-subtle disabled:opacity-50"
                >
                  Tambahkan
                </button>
              </div>
            ) : null}
          </div>

          {project.conversations.length === 0 ? (
            <p className="mt-3 text-[13px] text-muted">
              Belum ada percakapan dalam project ini.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border-subtle">
              {project.conversations.map((conv) => (
                <li
                  key={conv.id}
                  className="flex items-center justify-between gap-3 py-2.5 text-[13px]"
                >
                  <Link
                    href={`/chat/${conv.id}`}
                    className="inline-flex min-w-0 flex-1 items-center gap-2 font-medium text-ink hover:text-accent"
                  >
                    <MessageSquare className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
                    <span className="truncate">{conv.title}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleRemoveConversation(conv.id)}
                    className="text-[12px] text-muted hover:text-danger"
                  >
                    Keluarkan
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-[14px] border border-border-subtle bg-card p-5">
          <h2 className="text-[16px] font-semibold text-ink">
            Dokumen ({project.documents.length})
          </h2>
          {project.documents.length === 0 ? (
            <p className="mt-2 text-[13px] text-muted">
              Belum ada dokumen. Unggah PDF/DOCX/TXT/MD untuk RAG akan tersedia pada Fase 4.
            </p>
          ) : (
            <ul className="mt-3 divide-y divide-border-subtle">
              {project.documents.map((doc) => (
                <li
                  key={doc.id}
                  className="flex items-center gap-2 py-2 text-[13px] text-ink"
                >
                  <FileText className="h-4 w-4 text-muted" aria-hidden="true" />
                  <span className="truncate">{doc.filename}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
