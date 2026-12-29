"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  Gauge,
  Menu,
  MessageSquare,
  PanelRight,
  Settings,
  X,
} from "lucide-react";
import { HoshiLogo } from "./HoshiLogo";

interface AppShellProps {
  title: string;
  children: ReactNode;
  details: ReactNode;
  composer?: ReactNode;
  usagePercent?: number;
  usageLabel?: string;
}

export function AppShell({
  title,
  children,
  details,
  composer,
  usagePercent = 0,
  usageLabel = "0 token",
}: AppShellProps) {
  const pathname = usePathname();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);

  const clampedUsage = Math.max(0, Math.min(100, usagePercent));

  const navItems = [
    { href: "/", label: "Chat", icon: MessageSquare, active: pathname === "/" },
    {
      href: "/settings",
      label: "Settings",
      icon: Settings,
      active: pathname.startsWith("/settings"),
    },
  ];

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        setDetailsDrawerOpen(false);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between p-4 text-sidebar-fg">
      <div>
        <div className="flex items-center justify-between px-1 pb-6 pt-1">
          <Link
            href="/"
            className="inline-flex items-center rounded-lg focus-visible:outline-accent"
            aria-label="Beranda HOSHI"
            onClick={() => setSidebarOpen(false)}
          >
            <HoshiLogo variant="dark" />
          </Link>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Tutup navigasi"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-sidebar-muted hover:bg-sidebar-border hover:text-sidebar-fg md:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label="Navigasi utama" className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                aria-current={item.active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-[10px] px-3 py-2.5 text-[14px] font-medium transition-colors ${
                  item.active
                    ? "bg-accent-soft text-sidebar-fg"
                    : "text-sidebar-muted hover:bg-sidebar-border/60 hover:text-sidebar-fg"
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${item.active ? "text-accent" : "text-sidebar-muted"}`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <p className="mt-6 px-3 text-[12px] leading-relaxed text-sidebar-muted">
          Menu lainnya muncul bertahap saat fiturnya aktif sesuai roadmap fase.
        </p>
      </div>

      <div className="border-t border-sidebar-border pt-4">
        <div className="flex items-center justify-between text-[12px] text-sidebar-muted">
          <span className="inline-flex items-center gap-2 text-sidebar-fg">
            <Gauge className="h-4 w-4 text-sidebar-muted" aria-hidden="true" />
            Usage
          </span>
          <span aria-label={`Pemakaian kuota token ${clampedUsage}%`}>
            {clampedUsage}%
          </span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={clampedUsage}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Pemakaian kuota token"
          className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-sidebar-border"
        >
          <div
            className="h-full rounded-full bg-sidebar-fg transition-all"
            style={{ width: `${clampedUsage}%` }}
          />
        </div>
        <p className="mt-1.5 text-[12px] text-sidebar-muted">
          Kuota token · {usageLabel}
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-canvas p-0 md:p-3 lg:p-5">
      <div className="mx-auto flex h-dvh w-full max-w-[1440px] gap-[6px] overflow-hidden bg-ink p-[6px] md:h-[calc(100dvh-1.5rem)] md:rounded-[20px] lg:h-[calc(100dvh-2.5rem)] lg:rounded-[24px]">
        {/* Sidebar Desktop (>= 768px) */}
        <aside
          aria-label="Sidebar"
          className="hidden w-[260px] shrink-0 overflow-y-auto rounded-[12px] bg-sidebar md:block"
        >
          {sidebarContent}
        </aside>

        {/* Sidebar Drawer Mobile (< 768px) */}
        {sidebarOpen ? (
          <div className="fixed inset-0 z-40 flex md:hidden" role="dialog" aria-modal="true" aria-label="Menu navigasi">
            <div
              className="fixed inset-0 bg-[var(--scrim)]"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 h-full w-[260px] max-w-[82vw] overflow-y-auto bg-sidebar shadow-xl">
              {sidebarContent}
            </aside>
          </div>
        ) : null}

        {/* Area Utama: Chat + Composer terpisah */}
        <div className="flex min-w-0 flex-1 flex-col gap-[6px]">
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] bg-surface">
            <header className="flex h-[56px] shrink-0 items-center justify-between border-b border-border-subtle px-4">
              <div className="flex min-w-0 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Buka navigasi"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card text-ink hover:bg-surface md:hidden"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="truncate text-[16px] font-medium text-ink">
                  {title}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {!detailsOpen ? (
                  <button
                    type="button"
                    onClick={() => setDetailsOpen(true)}
                    aria-label="Tampilkan panel Details"
                    className="hidden h-9 w-9 items-center justify-center rounded-[10px] border border-border bg-card text-ink hover:bg-surface min-[1100px]:inline-flex"
                  >
                    <PanelRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setDetailsDrawerOpen(true)}
                  aria-label="Buka panel Details"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-border bg-card text-ink hover:bg-surface min-[1100px]:hidden"
                >
                  <PanelRight className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
              {children}
            </div>
          </main>

          {composer ? (
            <section
              aria-label="Composer pesan"
              className="shrink-0 rounded-[12px] bg-surface p-3 md:p-4"
            >
              {composer}
            </section>
          ) : null}
        </div>

        {/* Panel Details Desktop (>= 1100px) */}
        {detailsOpen ? (
          <aside
            aria-label="Details"
            className="hidden w-[300px] shrink-0 flex-col overflow-hidden rounded-[12px] bg-surface min-[1100px]:flex"
          >
            <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-border-subtle px-4">
              <h2 className="text-[16px] font-medium text-ink">Details</h2>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                aria-label="Sembunyikan panel Details"
                className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-border bg-card text-ink hover:bg-surface"
              >
                <PanelRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">{details}</div>
          </aside>
        ) : null}

        {/* Panel Details Drawer (< 1100px) */}
        {detailsDrawerOpen ? (
          <div
            className="fixed inset-0 z-40 flex justify-end min-[1100px]:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Panel Details"
          >
            <div
              className="fixed inset-0 bg-[var(--scrim)]"
              onClick={() => setDetailsDrawerOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 flex h-full w-[300px] max-w-[88vw] flex-col bg-surface shadow-xl">
              <div className="flex h-[56px] shrink-0 items-center justify-between border-b border-border-subtle px-4">
                <h2 className="text-[16px] font-medium text-ink">Details</h2>
                <button
                  type="button"
                  onClick={() => setDetailsDrawerOpen(false)}
                  aria-label="Tutup panel Details"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-border bg-card text-ink hover:bg-surface"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto p-4">{details}</div>
            </aside>
          </div>
        ) : null}
      </div>
    </div>
  );
}
