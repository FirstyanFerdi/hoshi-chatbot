"use client";

import { AlertCircle, CheckCircle2, Gauge, Loader2, Save, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import type { ProfileSettings, UsageLimitsSettings } from "@/server/services/settings";

interface ProfileManagerProps {
  initialProfile: ProfileSettings;
  initialUsageLimits: UsageLimitsSettings;
}

export function ProfileManager({
  initialProfile,
  initialUsageLimits,
}: ProfileManagerProps) {
  const [displayName, setDisplayName] = useState(initialProfile.displayName);
  const [systemPrompt, setSystemPrompt] = useState(initialProfile.systemPrompt);
  const [temperature, setTemperature] = useState(initialProfile.temperature);
  const [maxTokens, setMaxTokens] = useState(initialProfile.maxTokens);

  const [dailyTokenLimit, setDailyTokenLimit] = useState(
    initialUsageLimits.dailyTokenLimit,
  );
  const [monthlyTokenLimit, setMonthlyTokenLimit] = useState(
    initialUsageLimits.monthlyTokenLimit,
  );

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "error";
    message: string;
  } | null>(null);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);

    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          profile: {
            displayName: displayName.trim(),
            systemPrompt: systemPrompt.trim(),
            temperature: Number(temperature),
            maxTokens: Number(maxTokens),
          },
          usageLimits: {
            dailyTokenLimit: Number(dailyTokenLimit),
            monthlyTokenLimit: Number(monthlyTokenLimit),
          },
        }),
      });
      const json = (await res.json()) as {
        data?: { profile: ProfileSettings; usageLimits: UsageLimitsSettings };
        error?: { message?: string };
      };
      if (!res.ok || !json.data) {
        setFeedback({
          kind: "error",
          message: json.error?.message ?? "Gagal menyimpan pengaturan profile.",
        });
        return;
      }

      setDisplayName(json.data.profile.displayName);
      setSystemPrompt(json.data.profile.systemPrompt);
      setTemperature(json.data.profile.temperature);
      setMaxTokens(json.data.profile.maxTokens);
      setDailyTokenLimit(json.data.usageLimits.dailyTokenLimit);
      setMonthlyTokenLimit(json.data.usageLimits.monthlyTokenLimit);

      setFeedback({
        kind: "ok",
        message: "Pengaturan profile dan batas kuota token berhasil disimpan.",
      });
    } catch {
      setFeedback({
        kind: "error",
        message: "Gagal menghubungi server saat menyimpan pengaturan.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSave} className="mx-auto max-w-[780px] space-y-5">
      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h1 className="flex items-center gap-2 text-[20px] font-semibold text-ink">
          <User className="h-5 w-5 text-accent" aria-hidden="true" />
          <span>Profile &amp; Preferensi Model</span>
        </h1>
        <p className="mt-1 text-[13px] text-muted">
          Pengaturan ini dipakai sebagai default setiap kali Anda memulai chat
          baru atau mode perbandingan model.
        </p>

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
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            )}
            <span>{feedback.message}</span>
          </div>
        ) : null}

        <div className="mt-5 space-y-4">
          <div className="space-y-1">
            <label
              htmlFor="profile-display-name"
              className="block text-[12px] font-medium text-ink"
            >
              Nama Tampilan
            </label>
            <input
              id="profile-display-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-[8px] border border-border bg-surface/50 px-3 py-2 text-[13px] text-ink"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="profile-system-prompt"
              className="block text-[12px] font-medium text-ink"
            >
              System Prompt Default
            </label>
            <textarea
              id="profile-system-prompt"
              rows={5}
              required
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              className="w-full resize-y rounded-[8px] border border-border bg-surface/50 px-3 py-2 text-[13px] leading-relaxed text-ink"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="profile-temperature"
                className="flex items-center justify-between text-[12px] font-medium text-ink"
              >
                <span>Temperature</span>
                <span className="font-mono text-accent">{temperature.toFixed(2)}</span>
              </label>
              <input
                id="profile-temperature"
                type="range"
                min={0}
                max={2}
                step={0.05}
                value={temperature}
                onChange={(e) => setTemperature(Number(e.target.value))}
                className="w-full accent-accent"
              />
              <p className="text-[11px] text-muted">
                0 = lebih deterministik, 1+ = lebih kreatif.
              </p>
            </div>

            <div className="space-y-1">
              <label
                htmlFor="profile-max-tokens"
                className="block text-[12px] font-medium text-ink"
              >
                Batas Token Output
              </label>
              <input
                id="profile-max-tokens"
                type="number"
                min={128}
                max={16384}
                step={1}
                required
                value={maxTokens}
                onChange={(e) => setMaxTokens(Number(e.target.value))}
                className="w-full rounded-[8px] border border-border bg-surface/50 px-3 py-2 text-[13px] text-ink"
              />
              <p className="text-[11px] text-muted">Rentang 128 – 16.384 token.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="rounded-[14px] border border-border-subtle bg-card p-5">
        <h2 className="flex items-center gap-2 text-[16px] font-semibold text-ink">
          <Gauge className="h-4 w-4 text-accent" aria-hidden="true" />
          <span>Batas Usage Token</span>
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          Dipakai untuk menghitung persentase bar Usage di sidebar dan menampilkan
          peringatan di Dashboard &amp; Analytics.
        </p>

        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <label
              htmlFor="limit-daily-tokens"
              className="block text-[12px] font-medium text-ink"
            >
              Batas Token Harian
            </label>
            <input
              id="limit-daily-tokens"
              type="number"
              min={1000}
              max={100000000}
              step={1}
              required
              value={dailyTokenLimit}
              onChange={(e) => setDailyTokenLimit(Number(e.target.value))}
              className="w-full rounded-[8px] border border-border bg-surface/50 px-3 py-2 text-[13px] text-ink"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="limit-monthly-tokens"
              className="block text-[12px] font-medium text-ink"
            >
              Batas Token Bulanan
            </label>
            <input
              id="limit-monthly-tokens"
              type="number"
              min={1000}
              max={1000000000}
              step={1}
              required
              value={monthlyTokenLimit}
              onChange={(e) => setMonthlyTokenLimit(Number(e.target.value))}
              className="w-full rounded-[8px] border border-border bg-surface/50 px-3 py-2 text-[13px] text-ink"
            />
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 rounded-[10px] bg-accent px-5 py-2 text-[14px] font-semibold text-card hover:opacity-90 disabled:opacity-60"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Simpan Pengaturan</span>
          </button>
        </div>
      </section>
    </form>
  );
}
