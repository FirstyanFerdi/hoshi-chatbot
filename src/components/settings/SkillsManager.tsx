"use client";

import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useState, type FormEvent } from "react";
import type { SkillDTO } from "@/server/services/skills";

interface SkillsManagerProps {
  initialSkills: SkillDTO[];
}

export function SkillsManager({ initialSkills }: SkillsManagerProps) {
  const [skills, setSkills] = useState<SkillDTO[]>(initialSkills);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);

  function resetForm() {
    setEditingId(null);
    setName("");
    setDescription("");
    setInstructions("");
    setShowForm(false);
  }

  function startEdit(skill: SkillDTO) {
    setEditingId(skill.id);
    setName(skill.name);
    setDescription(skill.description);
    setInstructions(skill.instructions);
    setShowForm(true);
    setFeedback(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFeedback(null);

    try {
      const url = editingId ? `/api/skills/${editingId}` : "/api/skills";
      const method = editingId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim(),
          instructions: instructions.trim(),
        }),
      });
      const json = (await res.json()) as {
        data?: SkillDTO;
        error?: { message?: string };
      };

      if (!res.ok || !json.data) {
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menyimpan skill.",
        });
        return;
      }

      const saved = json.data;
      setSkills((prev) =>
        editingId
          ? prev.map((s) => (s.id === saved.id ? saved : s))
          : [...prev, saved].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setFeedback({
        kind: "ok",
        message: editingId
          ? `Skill "${saved.name}" diperbarui.`
          : `Skill kustom "${saved.name}" ditambahkan.`,
      });
      resetForm();
    } catch {
      setFeedback({
        kind: "error",
        message: "Gagal menghubungi server saat menyimpan skill.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleEnabled(skill: SkillDTO) {
    setFeedback(null);
    const prev = skills;
    setSkills((list) =>
      list.map((s) => (s.id === skill.id ? { ...s, enabled: !s.enabled } : s)),
    );
    try {
      const res = await fetch(`/api/skills/${skill.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: !skill.enabled }),
      });
      if (!res.ok) {
        setSkills(prev);
        setFeedback({ kind: "error", message: "Gagal mengubah status skill." });
        return;
      }
      const json = (await res.json()) as { data?: SkillDTO };
      if (json.data) {
        setSkills((list) =>
          list.map((s) => (s.id === json.data!.id ? json.data! : s)),
        );
      }
    } catch {
      setSkills(prev);
      setFeedback({ kind: "error", message: "Gagal menghubungi server." });
    }
  }

  async function handleDelete(skill: SkillDTO) {
    setFeedback(null);
    try {
      const res = await fetch(`/api/skills/${skill.id}`, { method: "DELETE" });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menghapus skill.",
        });
        return;
      }
      setSkills((list) => list.filter((s) => s.id !== skill.id));
      setFeedback({
        kind: "ok",
        message: `Skill "${skill.name}" dihapus.`,
      });
    } catch {
      setFeedback({ kind: "error", message: "Gagal menghapus skill." });
    }
  }

  return (
    <section
      id="skills"
      aria-labelledby="skills-heading"
      className="mx-auto mt-6 max-w-[780px] space-y-4"
    >
      <div className="rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2
              id="skills-heading"
              className="flex items-center gap-2 text-[18px] font-semibold text-ink"
            >
              <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
              <span>Skills Kustom &amp; Bawaan</span>
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              Skill yang ditautkan ke project otomatis ditambahkan ke system prompt
              saat berdiskusi di project tersebut.
            </p>
          </div>
          {!showForm ? (
            <button
              type="button"
              onClick={() => {
                resetForm();
                setShowForm(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-[10px] bg-accent px-3.5 py-2 text-[14px] font-semibold text-card hover:opacity-90"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Tambah Skill</span>
            </button>
          ) : null}
        </div>

        {feedback ? (
          <div
            role={feedback.kind === "error" ? "alert" : "status"}
            className={`mt-4 flex items-center gap-2 rounded-[10px] border px-3 py-2 text-[12px] ${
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

        {showForm ? (
          <form
            onSubmit={handleSubmit}
            className="mt-4 space-y-3 rounded-[12px] border border-border bg-surface/60 p-4"
          >
            <h3 className="text-[14px] font-semibold text-ink">
              {editingId ? "Edit Skill" : "Skill Kustom Baru"}
            </h3>
            <div className="space-y-1">
              <label
                htmlFor="skill-name"
                className="block text-[12px] font-medium text-ink"
              >
                Nama Skill
              </label>
              <input
                id="skill-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Mis. Reviewer Paper IEEE"
                className="w-full rounded-[8px] border border-border bg-card px-3 py-2 text-[13px] text-ink"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="skill-desc"
                className="block text-[12px] font-medium text-ink"
              >
                Deskripsi Singkat
              </label>
              <input
                id="skill-desc"
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Kapan skill ini digunakan"
                className="w-full rounded-[8px] border border-border bg-card px-3 py-2 text-[13px] text-ink"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="skill-instructions"
                className="block text-[12px] font-medium text-ink"
              >
                Instruksi Prompt
              </label>
              <textarea
                id="skill-instructions"
                rows={4}
                required
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Tulis instruksi gaya jawaban, format, atau checklist khusus…"
                className="w-full resize-y rounded-[8px] border border-border bg-card px-3 py-2 text-[13px] text-ink"
              />
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={resetForm}
                className="rounded-[8px] border border-border bg-card px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-surface"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-[8px] bg-accent px-4 py-1.5 text-[14px] font-semibold text-card hover:opacity-90 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : null}
                <span>{editingId ? "Simpan Perubahan" : "Simpan Skill"}</span>
              </button>
            </div>
          </form>
        ) : null}
      </div>

      <ul className="space-y-2.5">
        {skills.map((skill) => (
          <li
            key={skill.id}
            className="rounded-[12px] border border-border-subtle bg-card p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-[14px] font-semibold text-ink">
                    {skill.name}
                  </h3>
                  <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] text-muted">
                    {skill.builtIn ? "Bawaan" : "Kustom"}
                  </span>
                </div>
                {skill.description ? (
                  <p className="text-[12px] text-muted">{skill.description}</p>
                ) : null}
                <p className="rounded-[8px] bg-surface/60 px-2.5 py-1.5 text-[11px] leading-relaxed text-ink">
                  {skill.instructions}
                </p>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-[12px] text-ink">
                  <input
                    type="checkbox"
                    checked={skill.enabled}
                    onChange={() => void handleToggleEnabled(skill)}
                    aria-label={`Aktifkan skill ${skill.name}`}
                    className="h-4 w-4 accent-accent"
                  />
                  <span>{skill.enabled ? "Aktif" : "Mati"}</span>
                </label>
                <button
                  type="button"
                  onClick={() => startEdit(skill)}
                  aria-label={`Edit skill ${skill.name}`}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-surface text-ink hover:bg-border-subtle"
                >
                  <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                {!skill.builtIn ? (
                  <button
                    type="button"
                    onClick={() => void handleDelete(skill)}
                    aria-label={`Hapus skill ${skill.name}`}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-surface text-danger hover:bg-danger/10"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
