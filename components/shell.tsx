"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import {
  BarChart3, Bell, CalendarCheck, CreditCard, Dumbbell, IdCard, LayoutDashboard, ListTodo, LogOut, Menu,
  MessageCircle, ScanLine, Settings, Tags, UserPlus, Users, Workflow, X, type LucideIcon,
} from "lucide-react";
import { signOut } from "@/app/actions/auth";
import type { Role } from "@/lib/auth";
import type { Dictionary } from "@/lib/i18n";
import { Brand } from "./brand";
import { useI18n } from "./i18n-provider";
import { Toggles } from "./toggles";

type Item = { href: string; key: keyof Dictionary["nav"]; icon: LucideIcon };

const NAV: Record<Role, Item[]> = {
  admin: [
    { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
    { href: "/members", key: "members", icon: Users },
    { href: "/checkin", key: "checkin", icon: ScanLine },
    { href: "/leads", key: "leads", icon: UserPlus },
    { href: "/payments", key: "payments", icon: CreditCard },
    { href: "/tasks", key: "tasks", icon: ListTodo },
    { href: "/attendance", key: "attendance", icon: CalendarCheck },
    { href: "/automations", key: "automations", icon: Workflow },
    { href: "/messages", key: "messages", icon: MessageCircle },
    { href: "/trainers", key: "trainers", icon: Dumbbell },
    { href: "/plans", key: "plans", icon: Tags },
    { href: "/reports", key: "reports", icon: BarChart3 },
    { href: "/settings", key: "settings", icon: Settings },
  ],
  trainer: [
    { href: "/dashboard", key: "dashboard", icon: LayoutDashboard },
    { href: "/members", key: "members", icon: Users },
    { href: "/checkin", key: "checkin", icon: ScanLine },
    { href: "/tasks", key: "tasks", icon: ListTodo },
    { href: "/leads", key: "leads", icon: UserPlus },
    { href: "/attendance", key: "attendance", icon: CalendarCheck },
  ],
  member: [
    { href: "/me", key: "home", icon: IdCard },
    { href: "/me/attendance", key: "myAttendance", icon: CalendarCheck },
    { href: "/me/payments", key: "myPayments", icon: CreditCard },
    { href: "/me/workout", key: "workout", icon: Dumbbell },
    { href: "/me/notifications", key: "notifications", icon: Bell },
  ],
};

export function Shell({ role, userName, children }: { role: Role; userName: string; children: React.ReactNode }) {
  const { t } = useI18n();
  const path = usePathname();
  const [drawer, setDrawer] = useState(false);
  const items = NAV[role];
  const primary = items.length > 5 ? items.slice(0, 4) : items;
  const active = (href: string) => path === href || (href !== "/me" && path.startsWith(href + "/"));

  useEffect(() => setDrawer(false), [path]);

  const sidebar = (
    <div className="flex h-full flex-col bg-[#18171b] p-3 text-white">
      <div className="px-2 py-3"><Brand name={t.app.name} inverted /></div>
      <nav className="mt-2 flex-1 space-y-0.5 overflow-y-auto">
        {items.map(({ href, key, icon: Icon }) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
                className={`flex min-h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition ${active(href) ? "bg-[var(--accent)] text-white" : "text-white/70 hover:bg-white/10 hover:text-white"}`}>
            <Icon className="size-[18px]" aria-hidden />{t.nav[key]}
          </Link>
        ))}
      </nav>
      <div className="border-t border-white/10 pt-3">
        <p className="truncate px-3 text-sm font-semibold">{userName}</p>
        <form action={signOut}>
          <button className="mt-1 flex min-h-10 w-full items-center gap-3 rounded-xl px-3 text-sm text-white/70 hover:bg-white/10 hover:text-white">
            <LogOut className="size-[18px]" aria-hidden />{t.nav.signOut}
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:pl-60">
      <aside className="no-print fixed inset-y-0 left-0 z-30 hidden w-60 lg:block">{sidebar}</aside>

      <header className="no-print sticky top-0 z-20 flex items-center justify-between gap-2 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur lg:justify-end lg:border-0 lg:px-8 lg:pt-4">
        <span className="lg:hidden"><Brand name={t.app.name} /></span>
        <div className="flex gap-2"><Toggles /></div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-28 pt-4 lg:px-8 lg:pb-12 lg:pt-1">{children}</main>

      <nav className="no-print fixed inset-x-0 bottom-0 z-30 flex border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden">
        {primary.map(({ href, key, icon: Icon }) => (
          <Link key={href} href={href} aria-current={active(href) ? "page" : undefined}
                className={`flex min-h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold ${active(href) ? "text-accent" : "text-muted"}`}>
            <Icon className="size-5" aria-hidden /><span className="max-w-full truncate px-0.5">{t.nav[key]}</span>
          </Link>
        ))}
        {items.length > primary.length && (
          <button onClick={() => setDrawer(true)} className="flex min-h-16 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-muted">
            <Menu className="size-5" aria-hidden />{t.nav.more}
          </button>
        )}
      </nav>

      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label={t.nav.more}>
          <button className="absolute inset-0 bg-black/50" onClick={() => setDrawer(false)} aria-label={t.common.close} />
          <div className="absolute inset-y-0 right-0 w-64">
            {sidebar}
            <button className="absolute right-3 top-4 text-white" onClick={() => setDrawer(false)} aria-label={t.common.close}><X className="size-5" /></button>
          </div>
        </div>
      )}
    </div>
  );
}
