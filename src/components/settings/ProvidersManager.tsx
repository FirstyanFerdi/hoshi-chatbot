"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  KeyRound,
  List,
  Loader2,
  Pencil,
  PlugZap,
  Plus,
  Trash2,
  Wrench,
} from "lucide-react";
import type { ProviderType } from "@/lib/validators/provider";
import {
  PROVIDER_PRESETS,
  PROVIDER_TYPE_LABELS,
  type ProviderPreset,
} from "@/server/llm/presets";
import type { ProviderPublic } from "@/server/services/providers";

interface FormState {
  name: string;
  type: ProviderType;
  baseUrl: string;
  apiKey: string;
  clearApiKey: boolean;
  defaultModel: string;
  supportsTools: boolean;
  supportsVision: boolean;
}

interface ProviderFeedback {
  kind: "ok" | "error" | "loading";
  message: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  type: "openai_compatible",
  baseUrl: "",
  apiKey: "",
  clearApiKey: false,
  defaultModel: "",
  supportsTools: true,
  supportsVision: false,
};

export function ProvidersManager() {
  const [providers, setProviders] = useState<ProviderPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [activePresetHint, setActivePresetHint] = useState<string | null>(null);
  const [requiresKeyHint, setRequiresKeyHint] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [formFeedback, setFormFeedback] = useState<ProviderFeedback | null>(null);

  const [cardFeedback, setCardFeedback] = useState<Record<string, ProviderFeedback>>({});
  const [cardModels, setCardModels] = useState<Record<string, string[]>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadProviders = useCallback(async (showSpinner = true) => {
    if (showSpinner) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const res = await fetch("/api/providers", { cache: "no-store" });
      const json = (await res.json()) as {
        data?: ProviderPublic[];
        error?: { message?: string };
      };
      if (!res.ok) {
        setLoadError(json.error?.message ?? "Gagal memuat daftar provider.");
        return;
      }
      setProviders(json.data ?? []);
    } catch {
      setLoadError("Tidak dapat menghubungi server untuk memuat provider.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchInitial() {
      try {
        const res = await fetch("/api/providers", {
          cache: "no-store",
          signal: controller.signal,
        });
        const json = (await res.json()) as {
          data?: ProviderPublic[];
          error?: { message?: string };
        };
        if (controller.signal.aborted) return;
        if (!res.ok) {
          setLoadError(json.error?.message ?? "Gagal memuat daftar provider.");
          return;
        }
        setProviders(json.data ?? []);
      } catch {
        if (controller.signal.aborted) return;
        setLoadError("Tidak dapat menghubungi server untuk memuat provider.");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void fetchInitial();
    return () => controller.abort();
  }, []);

  const editingProvider = editingId
    ? providers.find((item) => item.id === editingId) ?? null
    : null;

  function applyPreset(preset: ProviderPreset) {
    setEditingId(null);
    setForm({
      name: preset.name,
      type: preset.type,
      baseUrl: preset.baseUrl,
      apiKey: "",
      clearApiKey: false,
      defaultModel: "",
      supportsTools: preset.supportsTools,
      supportsVision: preset.supportsVision,
    });
    setActivePresetHint(preset.hint ?? null);
    setRequiresKeyHint(preset.requiresKey);
    setFormFeedback(null);
  }

  function startEdit(provider: ProviderPublic) {
    setEditingId(provider.id);
    setForm({
      name: provider.name,
      type: provider.type,
      baseUrl: provider.baseUrl,
      apiKey: "",
      clearApiKey: false,
      defaultModel: provider.defaultModel ?? "",
      supportsTools: provider.supportsTools,
      supportsVision: provider.supportsVision,
    });
    setActivePresetHint(null);
    setRequiresKeyHint(provider.type !== "openai_compatible" || provider.hasKey);
    setFormFeedback(null);
  }

  function resetForm() {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setActivePresetHint(null);
    setRequiresKeyHint(true);
    setFormFeedback(null);
  }

  async function handleTestDraft() {
    setFormFeedback({ kind: "loading", message: "Menguji koneksi ke provider…" });
    try {
      const res = await fetch("/api/providers/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: editingId ?? undefined,
          type: form.type,
          baseUrl: form.baseUrl,
          apiKey: form.apiKey.trim() || undefined,
          clearApiKey: form.clearApiKey,
        }),
      });
      const json = (await res.json()) as {
        data?: { ok: boolean; message: string };
        error?: { message?: string };
      };

      if (!res.ok) {
        setFormFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menguji koneksi provider.",
        });
        return;
      }

      setFormFeedback({
        kind: json.data?.ok ? "ok" : "error",
        message: json.data?.message ?? "Pengujian selesai.",
      });
    } catch {
      setFormFeedback({
        kind: "error",
        message: "Tidak dapat menghubungi server saat menguji koneksi.",
      });
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFormFeedback(null);

    try {
      const isEdit = Boolean(editingId);
      const url = isEdit ? `/api/providers/${editingId}` : "/api/providers";
      const method = isEdit ? "PATCH" : "POST";

      const payload: Record<string, unknown> = {
        name: form.name,
        type: form.type,
        baseUrl: form.baseUrl,
        defaultModel: form.defaultModel.trim() || null,
        supportsTools: form.supportsTools,
        supportsVision: form.supportsVision,
      };
      if (form.apiKey.trim().length > 0) {
        payload.apiKey = form.apiKey.trim();
      } else if (isEdit && form.clearApiKey) {
        payload.clearApiKey = true;
      }

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as {
        data?: ProviderPublic;
        error?: { message?: string };
      };

      if (!res.ok) {
        setFormFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menyimpan provider.",
        });
        return;
      }

      await loadProviders();
      setEditingId(null);
      setForm(EMPTY_FORM);
      setActivePresetHint(null);
      setFormFeedback({
        kind: "ok",
        message: isEdit
          ? "Perubahan provider berhasil disimpan."
          : "Provider baru berhasil ditambahkan.",
      });
    } catch {
      setFormFeedback({
        kind: "error",
        message: "Terjadi kesalahan jaringan saat menyimpan provider.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleTestCard(id: string) {
    setCardFeedback((prev) => ({
      ...prev,
      [id]: { kind: "loading", message: "Menguji koneksi…" },
    }));

    try {
      const res = await fetch(`/api/providers/${id}/test`, { method: "POST" });
      const json = (await res.json()) as {
        data?: { ok: boolean; message: string };
        error?: { message?: string };
      };

      if (!res.ok) {
        setCardFeedback((prev) => ({
          ...prev,
          [id]: {
            kind: "error",
            message: json.error?.message ?? "Pengujian koneksi gagal.",
          },
        }));
        return;
      }

      setCardFeedback((prev) => ({
        ...prev,
        [id]: {
          kind: json.data?.ok ? "ok" : "error",
          message: json.data?.message ?? "Selesai.",
        },
      }));
    } catch {
      setCardFeedback((prev) => ({
        ...prev,
        [id]: { kind: "error", message: "Tidak dapat menghubungi server." },
      }));
    }
  }

  async function handleFetchModels(id: string) {
    setCardFeedback((prev) => ({
      ...prev,
      [id]: { kind: "loading", message: "Mengambil daftar model…" },
    }));

    try {
      const res = await fetch(`/api/providers/${id}/models`, { cache: "no-store" });
      const json = (await res.json()) as {
        data?: { models: string[] };
        error?: { message?: string };
      };

      if (!res.ok) {
        setCardFeedback((prev) => ({
          ...prev,
          [id]: {
            kind: "error",
            message: `${json.error?.message ?? "Gagal mengambil daftar model."} Anda dapat mengetik model manual lewat Edit.`,
          },
        }));
        return;
      }

      const models = json.data?.models ?? [];
      setCardModels((prev) => ({ ...prev, [id]: models }));
      setCardFeedback((prev) => ({
        ...prev,
        [id]: {
          kind: "ok",
          message:
            models.length > 0
              ? `Berhasil memuat ${models.length} model. Klik salah satu untuk menjadikannya default.`
              : "Daftar model kosong. Anda dapat mengetik nama model manual lewat Edit.",
        },
      }));
    } catch {
      setCardFeedback((prev) => ({
        ...prev,
        [id]: {
          kind: "error",
          message: "Gagal menghubungi server saat mengambil daftar model.",
        },
      }));
    }
  }

  async function handleSelectDefaultModel(id: string, model: string) {
    setCardFeedback((prev) => ({
      ...prev,
      [id]: { kind: "loading", message: `Menyimpan model default ${model}…` },
    }));
    try {
      const res = await fetch(`/api/providers/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defaultModel: model }),
      });
      const json = (await res.json()) as { error?: { message?: string } };
      if (!res.ok) {
        setCardFeedback((prev) => ({
          ...prev,
          [id]: {
            kind: "error",
            message: json.error?.message ?? "Gagal menyimpan model default.",
          },
        }));
        return;
      }
      await loadProviders();
      setCardFeedback((prev) => ({
        ...prev,
        [id]: { kind: "ok", message: `Model default diubah ke ${model}.` },
      }));
    } catch {
      setCardFeedback((prev) => ({
        ...prev,
        [id]: { kind: "error", message: "Gagal menghubungi server." },
      }));
    }
  }

  async function handleDelete(id: string) {
    setDeletingId(id);
    try {
      const res = await fetch(`/api/providers/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const json = (await res.json()) as { error?: { message?: string } };
        setCardFeedback((prev) => ({
          ...prev,
          [id]: {
            kind: "error",
            message: json.error?.message ?? "Gagal menghapus provider.",
          },
        }));
        return;
      }
      if (editingId === id) {
        resetForm();
      }
      setConfirmDeleteId(null);
      await loadProviders();
    } catch {
      setCardFeedback((prev) => ({
        ...prev,
        [id]: { kind: "error", message: "Gagal menghubungi server." },
      }));
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-[780px] space-y-6">
      <section aria-labelledby="provider-form-heading" className="rounded-[14px] border border-border-subtle bg-card p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h1 id="provider-form-heading" className="text-[18px] font-semibold text-ink">
              {editingId ? "Edit Provider LLM" : "Tambah Provider LLM"}
            </h1>
            <p className="mt-1 text-[12px] text-muted">
              Pilih preset cepat atau masukkan alamat server kompatibel secara manual. API key dienkripsi AES-256-GCM di server.
            </p>
          </div>
          {editingId ? (
            <button
              type="button"
              onClick={resetForm}
              className="rounded-[10px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-border-subtle"
            >
              Batal Edit
            </button>
          ) : null}
        </div>

        <div className="mt-4">
          <p className="text-[12px] font-medium text-muted">Preset cepat</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset)}
                className="rounded-full border border-border bg-surface px-3 py-1 text-[12px] font-medium text-ink transition-colors hover:border-accent hover:bg-card"
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        {activePresetHint ? (
          <p className="mt-3 rounded-[10px] border border-warning/30 bg-warning/10 px-3 py-2 text-[12px] text-ink">
            {activePresetHint}
          </p>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="provider-name" className="block text-[12px] font-medium text-ink">
                Nama Provider
              </label>
              <input
                id="provider-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="mis. OpenRouter Utama"
                className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink placeholder:text-muted/70"
              />
            </div>

            <div>
              <label htmlFor="provider-type" className="block text-[12px] font-medium text-ink">
                Tipe API
              </label>
              <select
                id="provider-type"
                value={form.type}
                onChange={(e) =>
                  setForm((f) => ({ ...f, type: e.target.value as ProviderType }))
                }
                className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink"
              >
                <option value="openai_compatible">OpenAI-compatible</option>
                <option value="anthropic">Anthropic Messages</option>
                <option value="gemini">Google Gemini</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="provider-base-url" className="block text-[12px] font-medium text-ink">
              Base URL
            </label>
            <input
              id="provider-base-url"
              type="url"
              required
              value={form.baseUrl}
              onChange={(e) => setForm((f) => ({ ...f, baseUrl: e.target.value }))}
              placeholder="https://api.openai.com/v1"
              className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink placeholder:text-muted/70"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="provider-api-key" className="block text-[12px] font-medium text-ink">
                API Key {!requiresKeyHint ? "(opsional)" : ""}
              </label>
              <input
                id="provider-api-key"
                type="password"
                autoComplete="new-password"
                value={form.apiKey}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    apiKey: e.target.value,
                    clearApiKey: e.target.value.length > 0 ? false : f.clearApiKey,
                  }))
                }
                placeholder={
                  editingProvider?.hasKey
                    ? `Tersimpan (••••${editingProvider.keyLast4 ?? ""}) — kosongkan jika tetap`
                    : "Masukkan API key provider"
                }
                className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink placeholder:text-muted/70"
              />
              {editingProvider?.hasKey ? (
                <label className="mt-2 inline-flex items-center gap-2 text-[12px] text-muted">
                  <input
                    type="checkbox"
                    checked={form.clearApiKey}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        clearApiKey: e.target.checked,
                        apiKey: e.target.checked ? "" : f.apiKey,
                      }))
                    }
                    className="h-3.5 w-3.5 accent-accent"
                  />
                  Hapus API key tersimpan
                </label>
              ) : null}
            </div>

            <div>
              <label htmlFor="provider-default-model" className="block text-[12px] font-medium text-ink">
                Model Default (opsional)
              </label>
              <input
                id="provider-default-model"
                type="text"
                value={form.defaultModel}
                onChange={(e) =>
                  setForm((f) => ({ ...f, defaultModel: e.target.value }))
                }
                placeholder="Ketik nama model manual"
                className="mt-1 w-full rounded-[10px] border border-border bg-surface/50 px-3 py-2 text-[14px] text-ink placeholder:text-muted/70"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-5 pt-1 text-[13px] text-ink">
            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.supportsTools}
                onChange={(e) =>
                  setForm((f) => ({ ...f, supportsTools: e.target.checked }))
                }
                className="h-4 w-4 accent-accent"
              />
              <span>Mendukung tool calling</span>
            </label>

            <label className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={form.supportsVision}
                onChange={(e) =>
                  setForm((f) => ({ ...f, supportsVision: e.target.checked }))
                }
                className="h-4 w-4 accent-accent"
              />
              <span>Mendukung baca gambar (vision)</span>
            </label>
          </div>

          {formFeedback ? (
            <FeedbackBanner feedback={formFeedback} />
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-[10px] bg-accent px-4 py-2 text-[14px] font-semibold text-card transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{editingId ? "Simpan Perubahan" : "Simpan Provider"}</span>
            </button>

            <button
              type="button"
              onClick={handleTestDraft}
              disabled={!form.baseUrl.trim() || saving}
              className="inline-flex items-center gap-2 rounded-[10px] border border-border bg-surface px-4 py-2 text-[14px] font-medium text-ink hover:bg-border-subtle disabled:opacity-60"
            >
              <PlugZap className="h-4 w-4" aria-hidden="true" />
              <span>Tes Koneksi</span>
            </button>
          </div>
        </form>
      </section>

      <section aria-labelledby="provider-list-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 id="provider-list-heading" className="text-[16px] font-semibold text-ink">
            Provider Tersimpan
          </h2>
          <span className="text-[12px] text-muted">{providers.length} provider</span>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 rounded-[14px] border border-border-subtle bg-card p-5 text-[14px] text-muted">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Memuat daftar provider…</span>
          </div>
        ) : loadError ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-danger/30 bg-danger/10 p-4 text-[14px] text-danger"
          >
            <span>{loadError}</span>
            <button
              type="button"
              onClick={() => void loadProviders(true)}
              className="rounded-[10px] border border-danger/40 bg-card px-3 py-1 text-[12px] font-medium text-ink"
            >
              Coba Lagi
            </button>
          </div>
        ) : providers.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-border bg-card/70 p-6 text-center text-[14px] text-muted">
            Belum ada provider tersimpan. Pilih preset di atas atau tambahkan server LLM lokal seperti Ollama.
          </div>
        ) : (
          <ul className="space-y-3">
            {providers.map((provider) => {
              const feedback = cardFeedback[provider.id];
              const models = cardModels[provider.id];
              const isConfirmingDelete = confirmDeleteId === provider.id;

              return (
                <li
                  key={provider.id}
                  className="rounded-[14px] border border-border-subtle bg-card p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-[16px] font-semibold text-ink">
                          {provider.name}
                        </h3>
                        <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-ink">
                          {PROVIDER_TYPE_LABELS[provider.type]}
                        </span>
                      </div>
                      <p className="truncate text-[12px] text-muted">
                        {provider.baseUrl}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-[12px] text-muted">
                        <span className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface px-2 py-0.5 text-ink">
                          <KeyRound className="h-3 w-3" aria-hidden="true" />
                          {provider.hasKey
                            ? `••••${provider.keyLast4 ?? ""}`
                            : "Tanpa key"}
                        </span>
                        {provider.defaultModel ? (
                          <span className="rounded-md border border-border-subtle bg-surface px-2 py-0.5 text-ink">
                            Model: {provider.defaultModel}
                          </span>
                        ) : null}
                        {provider.supportsTools ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface px-2 py-0.5 text-ink">
                            <Wrench className="h-3 w-3" aria-hidden="true" />
                            Tools
                          </span>
                        ) : null}
                        {provider.supportsVision ? (
                          <span className="inline-flex items-center gap-1 rounded-md border border-border-subtle bg-surface px-2 py-0.5 text-ink">
                            <Eye className="h-3 w-3" aria-hidden="true" />
                            Vision
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleTestCard(provider.id)}
                        className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-border-subtle"
                      >
                        <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
                        Tes Koneksi
                      </button>
                      <button
                        type="button"
                        onClick={() => handleFetchModels(provider.id)}
                        className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-border-subtle"
                      >
                        <List className="h-3.5 w-3.5" aria-hidden="true" />
                        Ambil Model
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(provider)}
                        aria-label={`Edit ${provider.name}`}
                        className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-border-subtle"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        Edit
                      </button>

                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1.5 rounded-[10px] border border-danger/40 bg-danger/10 px-2 py-1">
                          <span className="text-[12px] font-medium text-danger">
                            Hapus?
                          </span>
                          <button
                            type="button"
                            disabled={deletingId === provider.id}
                            onClick={() => handleDelete(provider.id)}
                            className="rounded-md bg-danger px-2 py-0.5 text-[12px] font-semibold text-card disabled:opacity-60"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-md border border-border bg-card px-2 py-0.5 text-[12px] text-ink"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(provider.id)}
                          aria-label={`Hapus ${provider.name}`}
                          className="inline-flex items-center gap-1.5 rounded-[10px] border border-border bg-surface px-3 py-1.5 text-[12px] font-medium text-danger hover:bg-danger/10"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>

                  {feedback ? (
                    <div className="mt-3">
                      <FeedbackBanner feedback={feedback} />
                    </div>
                  ) : null}

                  {models && models.length > 0 ? (
                    <div className="mt-3 border-t border-border-subtle pt-3">
                      <p className="text-[12px] font-medium text-muted">
                        Model tersedia ({models.length}):
                      </p>
                      <div className="mt-2 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
                        {models.map((model) => {
                          const isSelected = provider.defaultModel === model;
                          return (
                            <button
                              key={model}
                              type="button"
                              onClick={() =>
                                handleSelectDefaultModel(provider.id, model)
                              }
                              className={`rounded-full border px-2.5 py-0.5 text-[12px] transition-colors ${
                                isSelected
                                  ? "border-accent bg-accent/15 font-medium text-ink"
                                  : "border-border bg-surface text-ink hover:border-accent"
                              }`}
                            >
                              {model}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function FeedbackBanner({ feedback }: { feedback: ProviderFeedback }) {
  if (feedback.kind === "loading") {
    return (
      <div
        role="status"
        className="flex items-center gap-2 rounded-[10px] border border-border bg-surface px-3 py-2 text-[12px] text-muted"
      >
        <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
        <span>{feedback.message}</span>
      </div>
    );
  }

  if (feedback.kind === "error") {
    return (
      <div
        role="alert"
        className="flex items-start gap-2 rounded-[10px] border border-danger/30 bg-danger/10 px-3 py-2 text-[12px] text-danger"
      >
        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{feedback.message}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="flex items-start gap-2 rounded-[10px] border border-success/30 bg-success/10 px-3 py-2 text-[12px] text-ink"
    >
      <CheckCircle2
        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-success"
        aria-hidden="true"
      />
      <span>{feedback.message}</span>
    </div>
  );
}
