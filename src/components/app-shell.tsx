"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Clapperboard, Music2, ImageIcon, Sparkles, BookOpen,
  Scissors, Wand2, FolderOpen, Zap, Share2, Settings, Shield, Menu, X, LogOut, ChevronLeft,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

const nav = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/studio/video", label: "AI Video Studio", icon: Clapperboard },
  { href: "/studio/music", label: "AI Music Studio", icon: Music2 },
  { href: "/studio/image", label: "AI Image Studio", icon: ImageIcon },
  { href: "/studio/animation", label: "Animation Studio", icon: Sparkles },
  { href: "/studio/story", label: "Story Studio", icon: BookOpen },
  { href: "/studio/editor", label: "AI Video Editor", icon: Wand2 },
  { href: "/studio/clipper", label: "AI Clipper", icon: Scissors },
  { href: "/projects", label: "Projects & Assets", icon: FolderOpen },
  { href: "/automations", label: "Automations", icon: Zap },
  { href: "/channels", label: "Connected Channels", icon: Share2 },
  { href: "/settings", label: "Account Settings", icon: Settings },
];

export function AppShell({
  children,
  user,
}: {
  children: React.ReactNode;
  user: { name: string; email: string; role: string; credits: number; planName: string };
}) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  const renderNavLinks = (onNavigate?: () => void) => (
    <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
      {nav.map((item) => {
        const active = pathname === item.href || pathname.startsWith(item.href + "/");
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
              active ? "bg-accent/15 text-accent" : "text-muted hover:bg-panel-2 hover:text-text",
              collapsed && "justify-center px-2",
            )}
            title={collapsed ? item.label : undefined}
          >
            <item.icon className="h-4 w-4 shrink-0" />
            {!collapsed ? <span>{item.label}</span> : null}
          </Link>
        );
      })}
      {user.role === "admin" ? (
        <Link
          href="/admin"
          onClick={onNavigate}
          className={cn(
            "mt-2 flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-panel-2 hover:text-text",
            pathname.startsWith("/admin") && "bg-accent/15 text-accent",
            collapsed && "justify-center px-2",
          )}
        >
          <Shield className="h-4 w-4 shrink-0" />
          {!collapsed ? <span>Admin</span> : null}
        </Link>
      ) : null}
    </nav>
  );

  const renderSidebarContent = (onNavigate?: () => void) => (
    <>
      <div className={cn("flex items-center gap-3 border-b border-border px-4 py-4", collapsed && "justify-center px-2")}>
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-accent-2 font-bold text-white">M</div>
        {!collapsed ? <div className="min-w-0"><div className="truncate text-sm font-semibold">MJA Studio Pro</div><div className="truncate text-xs text-muted">Free plan · All features</div></div> : null}
      </div>
      <div className="scrollbar-thin flex-1 overflow-y-auto">{renderNavLinks(onNavigate)}</div>
      <div className="border-t border-border p-3">
        {!collapsed ? <div className="mb-3 truncate px-2 text-xs text-muted">{user.email}</div> : null}
        <button onClick={logout} className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted hover:bg-panel-2 hover:text-text", collapsed && "justify-center px-2")}>
          <LogOut className="h-4 w-4 shrink-0" /> {!collapsed ? "Sign out" : null}
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen bg-bg">
      <div className="hidden md:fixed md:inset-y-0 md:flex md:flex-col" style={{ width: collapsed ? 72 : 260 }}>
        <div className="flex h-full flex-col border-r border-border bg-panel/50 backdrop-blur">
          {renderSidebarContent()}
          <button onClick={() => setCollapsed(!collapsed)} className="absolute -right-3 top-20 flex h-6 w-6 items-center justify-center rounded-full border border-border bg-panel text-muted hover:text-text">
            <ChevronLeft className={cn("h-3.5 w-3.5 transition-transform", collapsed && "rotate-180")} />
          </button>
        </div>
      </div>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/60" onClick={() => setMobileOpen(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[280px] flex-col border-r border-border bg-panel">
            <button onClick={() => setMobileOpen(false)} className="absolute right-3 top-4 text-muted"><X className="h-5 w-5" /></button>
            {renderSidebarContent(() => setMobileOpen(false))}
          </div>
        </div>
      ) : null}

      <div style={{ marginLeft: undefined }} className={cn("md:transition-[margin]", collapsed ? "md:ml-[72px]" : "md:ml-[260px]")}>
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-bg/80 px-4 backdrop-blur md:px-6">
          <Button variant="ghost" size="icon" className="md:hidden" onClick={() => setMobileOpen(true)}><Menu className="h-5 w-5" /></Button>
          <div className="ml-auto flex items-center gap-3 text-sm text-muted">
            <span className="hidden sm:inline text-emerald-400">Free</span>
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-accent/20 text-xs font-semibold text-accent">{user.name.slice(0, 1).toUpperCase()}</div>
          </div>
        </header>
        <main className="p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
