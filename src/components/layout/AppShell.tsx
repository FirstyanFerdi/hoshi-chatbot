"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  Folder,
  Gauge,
  Home,
  LayoutGrid,
  Loader2,
  Menu,
  MessageSquare,
  PanelRight,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  User,
  Wrench,
  X,
} from "lucide-react";
import type { ConversationSummary } from "@/server/services/conversations";
import { HoshiLogo } from "./HoshiLogo";

interface AppShellProps {
  title: string;
  headerTitleSlot?: ReactNode;
  children: ReactNode;
  details: ReactNode;
  composer?: ReactNode;
  usagePercent?: number;
  usageLabel?: string;
  conversations?: ConversationSummary[];
  activeConversationId?: string | null;
  onConversationsChange?: (next: ConversationSummary[]) => void;
  onActiveTitleChange?: (newTitle: string) => void;
}

export function AppShell({
  title,
  headerTitleSlot,
  children,
  details,
  composer,
  usagePercent = 0,
  usageLabel = "0 token",
  conversations = [],
  activeConversationId = null,
  onConversationsChange,
  onActiveTitleChange,
}: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(true);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [detailsDrawerOpen, setDetailsDrawerOpen] = useState(false);

  const [localConversations, setLocalConversations] =
    useState<ConversationSummary[]>(conversations);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<ConversationSummary[] | null>(
    null,
  );
  const [searching, setSearching] = useState(false);

  const baseConversations = onConversationsChange
    ? conversations
    : localConversations;
  const isSearchActive = searchQuery.trim().length > 0;
  const displayedConversations = isSearchActive
    ? (searchResults ?? [])
    : baseConversations;

  function applyConversations(next: ConversationSummary[]) {
    if (onConversationsChange) {
      onConversationsChange(next);
    } else {
      setLocalConversations(next);
    }
    if (isSearchActive) {
      setSearchResults((prev) =>
        prev
          ? prev
              .filter((item) => next.some((n) => n.id === item.id))
              .map((item) => next.find((n) => n.id === item.id) ?? item)
          : prev,
      );
    }
  }

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/conversations?q=${encodeURIComponent(q)}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!res.ok) return;
        const json = (await res.json()) as { data?: ConversationSummary[] };
        if (!controller.signal.aborted) {
          setSearchResults(json.data ?? []);
        }
      } catch {
        // Abaikan jika dibatalkan atau gagal sementara.
      } finally {
        if (!controller.signal.aborted) {
          setSearching(false);
        }
      }
    }, 200);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const clampedUsage = Math.max(0, Math.min(100, usagePercent));

  const navItems = [
    {
      href: "/dashboard",
      label: "Dashboard",
      icon: Home,
      active: pathname.startsWith("/dashboard"),
    },
    {
      href: "/",
      label: "Chat",
      icon: MessageSquare,
      active: pathname === "/" || pathname.startsWith("/chat/"),
    },
    {
      href: "/projects",
      label: "Projects",
      icon: Folder,
      active: pathname.startsWith("/projects"),
    },
    {
      href: "/tools",
      label: "Tools",
      icon: Wrench,
      active: pathname.startsWith("/tools"),
    },
    {
      href: "/agent",
      label: "Data Agent",
      icon: FlaskConical,
      active: pathname.startsWith("/agent"),
    },
    {
      href: "/settings",
      label: "Settings",
      icon: Settings,
      active: pathname.startsWith("/settings"),
    },
  ];

  const footerNavItems = [
    {
      href: "/profile",
      label: "Profile",
      icon: User,
      active: pathname.startsWith("/profile"),
    },
    {
      href: "/analytics",
      label: "Analytics",
      icon: BarChart3,
      active: pathname.startsWith("/analytics"),
    },
  ];

  useEffect(() => {
    let active = true;
    try {
      const saved = window.localStorage.getItem("hoshi_nav_collapsed");
      if (saved === "false") {
        queueMicrotask(() => {
          if (active) setNavCollapsed(false);
        });
      }
    } catch {
      // Abaikan bila localStorage tidak tersedia.
    }
    return () => {
      active = false;
    };
  }, []);

  function setNavCollapsedPersist(next: boolean) {
    setNavCollapsed(next);
    try {
      window.localStorage.setItem("hoshi_nav_collapsed", String(next));
    } catch {
      // Abaikan bila localStorage tidak tersedia.
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
        setDetailsDrawerOpen(false);
        setEditingId(null);
        setConfirmDeleteId(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleRenameSubmit(id: string) {
    const trimmed = editTitle.trim();
    if (!trimmed) return;
    try {
      const res = await fetch(`/api/conversations/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: trimmed }),
      });
      if (!res.ok) return;
      const json = (await res.json()) as { data?: ConversationSummary };
      const updated = json.data;
      if (!updated) return;

      const next = baseConversations.map((c) => (c.id === id ? updated : c));
      applyConversations(next);
      if (activeConversationId === id) {
        onActiveTitleChange?.(updated.title);
      }
      setEditingId(null);
    } catch {
      // Abaikan diam-diam agar pengguna dapat mencoba lagi.
    }
  }

  async function handleDeleteConversation(id: string) {
    try {
      const res = await fetch(`/api/conversations/${id}`, { method: "DELETE" });
      if (!res.ok) return;
      const next = baseConversations.filter((c) => c.id !== id);
      applyConversations(next);
      setConfirmDeleteId(null);
      if (activeConversationId === id) {
        router.push("/");
      }
    } catch {
      // Tetap tampilkan item jika gagal menghapus.
    }
  }

  const renderSidebarContent = (idPrefix: string) => (
    <div className="flex h-full flex-col justify-between p-4 text-sidebar-fg">
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 items-center justify-between px-1 pb-4 pt-1">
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

        <div className="hoshi-sidebar-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
        <nav aria-label="Navigasi utama" className="shrink-0">
          {(() => {
            const activeItem = navItems.find((item) => item.active) ?? null;
            if (navCollapsed) {
              if (activeItem) {
                const Icon = activeItem.icon;
                return (
                  <div className="flex items-center gap-1 rounded-[10px] bg-accent-soft pr-1">
                    <Link
                      href={activeItem.href}
                      onClick={() => setSidebarOpen(false)}
                      aria-current="page"
                      className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px] px-3 py-2 text-[14px] font-medium text-sidebar-fg"
                    >
                      <Icon
                        className="h-4 w-4 shrink-0 text-accent"
                        aria-hidden="true"
                      />
                      <span className="truncate">{activeItem.label}</span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => setNavCollapsedPersist(false)}
                      aria-expanded={false}
                      aria-controls={`${idPrefix}-main-nav-list`}
                      aria-label="Tampilkan semua menu navigasi"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-sidebar-muted transition-colors hover:bg-sidebar-border/80 hover:text-sidebar-fg"
                    >
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              }
              return (
                <button
                  type="button"
                  onClick={() => setNavCollapsedPersist(false)}
                  aria-expanded={false}
                  aria-controls={`${idPrefix}-main-nav-list`}
                  aria-label="Tampilkan semua menu navigasi"
                  className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-sidebar-border bg-sidebar/60 px-3 py-2 text-[14px] font-medium text-sidebar-muted transition-colors hover:bg-sidebar-border/60 hover:text-sidebar-fg"
                >
                  <span className="inline-flex items-center gap-3">
                    <LayoutGrid className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Menu</span>
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              );
            }

            return (
              <div id={`${idPrefix}-main-nav-list`} className="space-y-1">
                {!activeItem ? (
                  <button
                    type="button"
                    onClick={() => setNavCollapsedPersist(true)}
                    aria-expanded={true}
                    aria-controls={`${idPrefix}-main-nav-list`}
                    aria-label="Ringkas menu navigasi"
                    className="flex w-full items-center justify-between gap-3 rounded-[10px] border border-sidebar-border bg-sidebar/60 px-3 py-2 text-[14px] font-medium text-sidebar-fg transition-colors hover:bg-sidebar-border/60"
                  >
                    <span className="inline-flex items-center gap-3">
                      <LayoutGrid className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
                      <span>Menu</span>
                    </span>
                    <ChevronUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                ) : null}
                {navItems.map((item) => {
                  const Icon = item.icon;
                  if (item.active) {
                    return (
                      <div
                        key={item.href}
                        className="flex items-center gap-1 rounded-[10px] bg-accent-soft pr-1"
                      >
                        <Link
                          href={item.href}
                          onClick={() => setSidebarOpen(false)}
                          aria-current="page"
                          className="flex min-w-0 flex-1 items-center gap-3 rounded-[10px] px-3 py-2 text-[14px] font-medium text-sidebar-fg"
                        >
                          <Icon
                            className="h-4 w-4 shrink-0 text-accent"
                            aria-hidden="true"
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                        <button
                          type="button"
                          onClick={() => setNavCollapsedPersist(true)}
                          aria-expanded={true}
                          aria-controls={`${idPrefix}-main-nav-list`}
                          aria-label="Ringkas menu navigasi"
                          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-sidebar-muted transition-colors hover:bg-sidebar-border/80 hover:text-sidebar-fg"
                        >
                          <ChevronUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  }
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => {
                        setNavCollapsedPersist(true);
                        setSidebarOpen(false);
                      }}
                      className="flex items-center gap-3 rounded-[10px] px-3 py-2 text-[14px] font-medium text-sidebar-muted transition-colors hover:bg-sidebar-border/60 hover:text-sidebar-fg"
                    >
                      <Icon
                        className="h-4 w-4 shrink-0 text-sidebar-muted"
                        aria-hidden="true"
                      />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            );
          })()}
        </nav>

        <div className="mt-4 flex min-h-0 flex-1 flex-col border-t border-sidebar-border pt-3">
          <div className="relative mb-2.5 shrink-0">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-sidebar-muted"
              aria-hidden="true"
            />
            <label htmlFor={`${idPrefix}-search-chat`} className="sr-only">
              Cari percakapan
            </label>
            <input
              id={`${idPrefix}-search-chat`}
              type="search"
              value={searchQuery}
              onChange={(e) => {
                const value = e.target.value;
                setSearchQuery(value);
                if (!value.trim()) {
                  setSearchResults(null);
                  setSearching(false);
                }
              }}
              placeholder="Cari chat…"
              className="h-8 w-full rounded-[8px] border border-sidebar-border bg-sidebar pl-8 pr-7 text-[12px] text-sidebar-fg placeholder:text-sidebar-muted"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setSearchResults(null);
                  setSearching(false);
                }}
                aria-label="Hapus pencarian"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-sidebar-muted hover:text-sidebar-fg"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center justify-between px-1">
            <span className="text-[11px] font-medium uppercase tracking-[0.08em] text-sidebar-muted">
              {isSearchActive ? "Hasil Cari" : "Riwayat"}
            </span>
            <Link
              href="/"
              onClick={() => setSidebarOpen(false)}
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-sidebar-fg hover:bg-sidebar-border"
            >
              <Plus className="h-3 w-3 text-accent" aria-hidden="true" />
              <span>Baru</span>
            </Link>
          </div>

          <div className="hoshi-sidebar-scroll mt-2 min-h-0 flex-1 overscroll-contain overflow-y-auto pr-1.5">
            {isSearchActive && searching ? (
              <p className="flex items-center gap-1.5 px-2 py-2 text-[12px] text-sidebar-muted">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                <span>Mencari…</span>
              </p>
            ) : displayedConversations.length === 0 ? (
              <p className="px-2 py-2 text-[12px] text-sidebar-muted">
                {isSearchActive
                  ? "Tidak ada hasil yang cocok."
                  : "Belum ada percakapan tersimpan."}
              </p>
            ) : (
              <ul className="space-y-1">
                {displayedConversations.map((conv) => {
                  const isActive = activeConversationId === conv.id;
                  const isEditing = editingId === conv.id;
                  const isDeleting = confirmDeleteId === conv.id;

                  if (isEditing) {
                    return (
                      <li key={conv.id} className="rounded-[8px] bg-sidebar-border/60 p-1.5">
                        <label htmlFor={`rename-${conv.id}`} className="sr-only">
                          Ubah judul percakapan
                        </label>
                        <input
                          id={`rename-${conv.id}`}
                          type="text"
                          value={editTitle}
                          autoFocus
                          onChange={(e) => setEditTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              void handleRenameSubmit(conv.id);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          className="w-full rounded-md border border-sidebar-border bg-sidebar px-2 py-1 text-[12px] text-sidebar-fg"
                        />
                        <div className="mt-1 flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => void handleRenameSubmit(conv.id)}
                            aria-label="Simpan judul"
                            className="inline-flex h-6 w-6 items-center justify-center rounded bg-accent text-card"
                          >
                            <Check className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            aria-label="Batal ubah judul"
                            className="inline-flex h-6 w-6 items-center justify-center rounded bg-sidebar text-sidebar-muted hover:text-sidebar-fg"
                          >
                            <X className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    );
                  }

                  return (
                    <li
                      key={conv.id}
                      className={`group flex items-center justify-between gap-1 rounded-[8px] px-2 py-1.5 text-[12px] transition-colors ${
                        isActive
                          ? "bg-sidebar-border text-sidebar-fg"
                          : "text-sidebar-muted hover:bg-sidebar-border/50 hover:text-sidebar-fg"
                      }`}
                    >
                      <Link
                        href={`/chat/${conv.id}`}
                        onClick={() => setSidebarOpen(false)}
                        className="min-w-0 flex-1 truncate"
                        title={conv.title}
                      >
                        {conv.title}
                      </Link>

                      {isDeleting ? (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleDeleteConversation(conv.id)}
                            aria-label={`Konfirmasi hapus ${conv.title}`}
                            className="rounded bg-danger px-1.5 py-0.5 text-[10px] font-semibold text-card"
                          >
                            Ya
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            aria-label="Batal hapus"
                            className="rounded bg-sidebar px-1.5 py-0.5 text-[10px] text-sidebar-muted"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <div className="flex shrink-0 items-center gap-0.5 opacity-80 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                          <button
                            type="button"
                            onClick={() => {
                              setEditTitle(conv.title);
                              setEditingId(conv.id);
                              setConfirmDeleteId(null);
                            }}
                            aria-label={`Ubah judul ${conv.title}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-sidebar hover:text-sidebar-fg"
                          >
                            <Pencil className="h-3 w-3" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmDeleteId(conv.id);
                              setEditingId(null);
                            }}
                            aria-label={`Hapus ${conv.title}`}
                            className="inline-flex h-6 w-6 items-center justify-center rounded hover:bg-sidebar hover:text-danger"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
        </div>
      </div>

      <div className="mt-3 shrink-0 space-y-2 border-t border-sidebar-border pt-3">
        <nav aria-label="Menu akun dan analitik" className="space-y-0.5">
          {footerNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setSidebarOpen(false)}
                aria-current={item.active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-[10px] px-3 py-1.5 text-[13px] font-medium transition-colors ${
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

        <div className="border-t border-sidebar-border pt-2.5">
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
            className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-sidebar-border"
          >
            <div
              className={`h-full rounded-full transition-all ${
                clampedUsage >= 100
                  ? "bg-danger"
                  : clampedUsage >= 80
                    ? "bg-warning"
                    : "bg-sidebar-fg"
              }`}
              style={{ width: `${clampedUsage}%` }}
            />
          </div>
          <p className="mt-1.5 truncate text-[12px] text-sidebar-muted">
            Kuota token · {usageLabel}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-canvas p-0 md:p-3 lg:p-5">
      <div className="mx-auto flex h-dvh w-full max-w-[1440px] gap-[6px] overflow-hidden bg-ink p-[6px] md:h-[calc(100dvh-1.5rem)] md:rounded-[20px] lg:h-[calc(100dvh-2.5rem)] lg:rounded-[24px]">
        {/* Sidebar Desktop (>= 768px) */}
        <aside
          aria-label="Sidebar"
          className="hidden w-[260px] shrink-0 overflow-hidden rounded-[12px] bg-sidebar md:block"
        >
          {renderSidebarContent("desktop-sidebar")}
        </aside>

        {/* Sidebar Drawer Mobile (< 768px) */}
        {sidebarOpen ? (
          <div
            className="fixed inset-0 z-40 flex md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Menu navigasi"
          >
            <div
              className="fixed inset-0 bg-[var(--scrim)]"
              onClick={() => setSidebarOpen(false)}
              aria-hidden="true"
            />
            <aside className="relative z-10 h-full w-[260px] max-w-[82vw] overflow-hidden bg-sidebar shadow-xl">
              {renderSidebarContent("mobile-sidebar")}
            </aside>
          </div>
        ) : null}

        {/* Area Utama: Chat + Composer terpisah */}
        <div className="flex min-w-0 flex-1 flex-col gap-[6px]">
          <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] bg-surface">
            <header className="flex h-[56px] shrink-0 items-center justify-between gap-2 border-b border-border-subtle px-4">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSidebarOpen(true)}
                  aria-label="Buka navigasi"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-border bg-card text-ink hover:bg-surface md:hidden"
                >
                  <Menu className="h-4 w-4" aria-hidden="true" />
                </button>
                {headerTitleSlot ?? (
                  <span className="truncate text-[16px] font-medium text-ink">
                    {title}
                  </span>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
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
