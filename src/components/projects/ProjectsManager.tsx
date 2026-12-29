"use client";

import Link from "next/link";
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
import {
  PROJECT_STATUS_LABELS,
  type ProjectStatus,
} from "@/lib/validators/project";
import type { ProjectSummary, SkillSummary } from "@/server/services/projects";

interface ProjectsManagerProps {
  initialProjects: ProjectSummary[];
  availableSkills: SkillSummary[];
}

export function ProjectsManager({
  initialProjects,
  availableSkills,
}: ProjectsManagerProps) {
  const [projects, setProjects] = useState<ProjectSummary[]>(initialProjects);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState<ProjectStatus>("in_progress");
  const [selectedSkillIds, setSelectedSkillIds] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  function toggleSkill(skillId: string) {
    setSelectedSkillIds((prev) =>
      prev.includes(skillId)
        ? prev.filter((id) => id !== skillId)
        : [...prev, skillId],
    );
  }

  async function refreshProjects() {
    const res = await fetch("/api/projects", { cache: "no-store" });
    if (res.ok) {
      const json = (await res.json()) as { data?: ProjectSummary[] };
      if (json.data) setProjects(json.data);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          status,
          skillIds: selectedSkillIds,
        }),
      });
      const json = (await res.json()) as {
        data?: ProjectSummary;
        error?: { message?: string };
      };
      if (!res.ok) {
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal membuat project.",
        });
        return;
      }
      setName("");
      setDescription("");
      setStatus("in_progress");
      setSelectedSkillIds([]);
      await refreshProjects();
      setFeedback({
        kind: "ok",
        message: "Project baru berhasil dibuat.",
      });
    } catch {
      setFeedback({
        kind: "error",
        message: "Gagal menghubungi server.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(id: string) {
    try {
      const res = await fetch(`/api/projects/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      setConfirmDeleteId(null);
      await refreshProjects();
    } catch {
      setFeedback({ kind: "error", message: "Gagal menghapus project." });
    }
  }

  return (
    <div className="mx-auto max-w-[820px] space-y-6">
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h1 className="text-[18px] font-semibold text-ink">Buat Project Baru</h1>
        <p className="mt-1 text-[12px] text-muted">
          Kelompokkan percakapan, dokumen kuliah, dan skill agar konteks kerja lebih rapi.
        </p>

        <form onSubmit={handleCreate} className="mt-4 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="project-name" className="block text-[12px] font-medium text-ink">
                Nama Project
              </label>
              <input
                id="project-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="mis. Riset Sistem Cerdas"
                className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink placeholder:text-muted/70"
              />
            </div>

            <div>
              <label htmlFor="project-status" className="block text-[12px] font-medium text-ink">
                Status
              </label>
              <select
                id="project-status"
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
            <label htmlFor="project-description" className="block text-[12px] font-medium text-ink">
              Deskripsi
            </label>
            <textarea
              id="project-description"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Tujuan singkat project ini…"
              className="mt-1 w-full resize-y rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink placeholder:text-muted/70"
            />
          </div>

          {availableSkills.length > 0 ? (
            <div>
              <p className="text-[12px] font-medium text-ink">Skills awal (opsional)</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {availableSkills.map((skill) => {
                  const active = selectedSkillIds.includes(skill.id);
                  return (
                    <button
                      key={skill.id}
                      type="button"
                      onClick={() => toggleSkill(skill.id)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] transition-colors ${
                        active
                          ? "border-accent bg-accent/15 font-medium text-ink"
                          : "border-border bg-surface text-ink hover:border-accent"
                      }`}
                    >
                      <Sparkles className="h-3 w-3 text-accent" aria-hidden="true" />
                      <span>{skill.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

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
            disabled={saving || !name.trim()}
            className="inline-flex items-center gap-2 rounded-[10px] bg-accent px-4 py-2 text-[14px] font-semibold text-card hover:opacity-90 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Buat Project</span>
          </button>
        </form>
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[16px] font-semibold text-ink">Daftar Project</h2>
          <span className="text-[12px] text-muted">{projects.length} project</span>
        </div>

        {projects.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-border bg-card/70 p-6 text-center text-[14px] text-muted">
            Belum ada project. Buat project pertama untuk mengelompokkan chat dan dokumen.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {projects.map((project) => (
              <article
                key={project.id}
                className="flex flex-col justify-between rounded-[14px] border border-border-subtle bg-card p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/projects/${project.id}`}
                      className="inline-flex min-w-0 items-center gap-2 font-semibold text-ink hover:text-accent"
                    >
                      <Folder className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                      <span className="truncate">{project.name}</span>
                    </Link>

                    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] text-ink">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${
                          project.status === "archived" ? "bg-muted" : "bg-success"
                        }`}
                        aria-hidden="true"
                      />
                      {PROJECT_STATUS_LABELS[project.status]}
                    </span>
                  </div>

                  {project.description ? (
                    <p className="mt-2 line-clamp-2 text-[12px] text-muted">
                      {project.description}
                    </p>
                  ) : null}

                  {project.skills.length > 0 ? (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {project.skills.map((skill) => (
                        <span
                          key={skill.id}
                          className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-0.5 text-[11px] text-ink"
                        >
                          <Sparkles className="h-2.5 w-2.5 text-accent" aria-hidden="true" />
                          {skill.name}
                        </span>
                      ))}
                    </div>
                  ) : null}
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-border-subtle pt-3 text-[12px] text-muted">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                      {project.conversationCount} chat
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                      {project.documentCount} dok
                    </span>
                  </div>

                  {confirmDeleteId === project.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => void handleDelete(project.id)}
                        className="rounded bg-danger px-2 py-0.5 text-[11px] font-semibold text-card"
                      >
                        Ya
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded border border-border bg-surface px-2 py-0.5 text-[11px] text-ink"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <Link
                        href={`/projects/${project.id}`}
                        className="font-medium text-ink hover:text-accent"
                      >
                        Buka
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(project.id)}
                        aria-label={`Hapus ${project.name}`}
                        className="rounded p-1 text-muted hover:text-danger"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
