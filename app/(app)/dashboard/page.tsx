import Link from "next/link";
import {
  AlertTriangle, CalendarClock, CheckCircle2, ChevronRight, IndianRupee, ListTodo, MessageCircle, ScanLine, Send,
  UserPlus, UserX, Users, Wallet, XCircle,
} from "lucide-react";
import { BarChart } from "@/components/bar-chart";
import { TaskList, type TaskRow } from "@/components/task-list";
import { Badge, EmptyState, PageHeader, Section, Stat } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, daysBetween, money, todayIST } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { whatsappLink } from "@/lib/links";
import { db } from "@/lib/supabase/server";

type Stats = {
  total_members: number; active_members: number; expired_members: number; new_leads: number; month_revenue: number;
  today_revenue: number; pending_dues: number; today_checkins: number; expiring_soon: number; inactive: number;
  tasks_due: number; manual_messages: number; failed_messages: number; inactive_days: number;
};

export default async function Dashboard() {
  const session = await requireRole("admin", "trainer");
  const { t, locale } = await getT();
  const supabase = await db();
  const today = todayIST();
  const tasksQuery = supabase.from("tasks")
    .select("id, type, title, due_on, status, member_id, lead_id, members(phone), leads(phone)")
    .eq("status", "open").lte("due_on", today).order("due_on").limit(8);
  const visitsQuery = supabase.rpc("attendance_by_day", { p_days: 14 });
  const dayLabel = (d: string) => date(d, locale, { year: undefined, month: "short" });

  if (session.role === "trainer") {
    const [mine, visits, tasks] = await Promise.all([
      supabase.from("members").select("id", { count: "exact", head: true }).is("archived_at", null),
      visitsQuery, tasksQuery,
    ]);
    const series = (visits.data ?? []) as { day: string; visits: number }[];
    return (
      <>
        <PageHeader title={fill(t.dashboard.hello, { name: session.name.split(" ")[0] })} subtitle={date(today, locale, { weekday: "long" })} />
        <div className="grid grid-cols-2 gap-3">
          <Stat label={t.dashboard.myMembers} value={mine.count ?? 0} icon={Users} href="/members" tone="accent" />
          <Stat label={t.dashboard.visitedToday} value={series.at(-1)?.visits ?? 0} icon={ScanLine} href="/attendance" tone="good" />
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Section title={t.dashboard.todayTasks}><TaskList tasks={(tasks.data ?? []) as unknown as TaskRow[]} emptyText={t.dashboard.noTasks} /></Section>
          <Section title={t.dashboard.visitsChart}>
            <BarChart tableLabel={t.common.showTable} columns={[t.common.date, t.attendance.total]}
              data={series.map((r) => ({ label: dayLabel(r.day), axis: String(Number(r.day.slice(8))), value: Number(r.visits), text: String(r.visits) }))} />
          </Section>
        </div>
      </>
    );
  }

  const [statsRes, revenue, visits, tasks, expiring, unpriced, settings, rules] = await Promise.all([
    supabase.rpc("dashboard_stats"),
    supabase.rpc("revenue_by_month", { p_months: 6 }),
    visitsQuery,
    tasksQuery,
    supabase.from("members").select("id, full_name, phone, membership_end").is("archived_at", null)
      .gte("membership_end", today).lte("membership_end", new Date(Date.parse(today) + 7 * 86_400_000).toISOString().slice(0, 10))
      .order("membership_end").limit(8),
    supabase.from("membership_plans").select("id").eq("active", true).gt("price", 0).limit(1),
    supabase.from("gym_settings").select("upi_id, admin_whatsapp, app_url").single(),
    supabase.from("automation_rules").select("key").eq("enabled", true).neq("key", "lead_followup"),
  ]);
  if (statsRes.error) throw statsRes.error;
  const s = statsRes.data as Stats;
  const months = (revenue.data ?? []) as { month: string; amount: number }[];
  const series = (visits.data ?? []) as { day: string; visits: number }[];

  const setup = [
    !unpriced.data?.length && { text: t.dashboard.setupPrices, href: "/plans" },
    !settings.data?.upi_id && { text: t.dashboard.setupUpi, href: "/settings" },
    !settings.data?.app_url && { text: t.dashboard.setupUrl, href: "/settings" },
    !settings.data?.admin_whatsapp && { text: t.dashboard.setupPhone, href: "/settings" },
    !rules.data?.length && { text: t.dashboard.setupAutomations, href: "/automations" },
  ].filter(Boolean) as { text: string; href: string }[];

  const attention = [
    { n: s.expiring_soon, label: t.dashboard.expiringSoon, href: "/members?status=expiring", icon: CalendarClock, tone: "warn" as const },
    { n: s.expired_members, label: t.dashboard.expired, href: "/members?status=expired", icon: XCircle, tone: "bad" as const },
    { n: s.inactive, label: fill(t.dashboard.inactiveMembers, { days: s.inactive_days }), href: "/members?status=inactive", icon: UserX, tone: "warn" as const },
    { n: s.tasks_due, label: t.dashboard.tasksDue, href: "/tasks", icon: ListTodo, tone: "accent" as const },
    { n: s.manual_messages, label: t.dashboard.manualMessages, href: "/messages?status=manual", icon: Send, tone: "accent" as const },
    { n: s.failed_messages, label: t.dashboard.failedMessages, href: "/messages?status=failed", icon: AlertTriangle, tone: "bad" as const },
  ].filter((x) => x.n > 0);

  return (
    <>
      <PageHeader title={t.dashboard.title} subtitle={date(today, locale, { weekday: "long" })}>
        <Link href="/checkin" className="btn"><ScanLine className="size-4" />{t.nav.checkin}</Link>
        <Link href="/members/new" className="btn btn-primary"><UserPlus className="size-4" />{t.members.add}</Link>
      </PageHeader>

      {!!setup.length && (
        <Section title={t.dashboard.setup} className="mb-4 !border-accent">
          <ul className="grid gap-1 sm:grid-cols-2">
            {setup.map((x) => (
              <li key={x.text}>
                <Link href={x.href} className="flex min-h-10 items-center justify-between gap-2 rounded-xl px-3 text-sm font-medium hover:bg-surface-2">
                  {x.text}<ChevronRight className="size-4 shrink-0 text-muted" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label={t.dashboard.activeMembers} value={s.active_members} hint={fill(t.dashboard.ofTotal, { total: s.total_members })} icon={Users} href="/members?status=active" tone="good" />
        <Stat label={t.dashboard.monthRevenue} value={money(s.month_revenue, locale)} hint={fill(t.dashboard.todayRevenue, { amount: money(s.today_revenue, locale) })} icon={IndianRupee} href="/payments" tone="accent" />
        <Stat label={t.dashboard.pendingDues} value={money(s.pending_dues, locale)} icon={Wallet} href="/payments?view=dues" tone={s.pending_dues > 0 ? "warn" : "neutral"} />
        <Stat label={t.dashboard.newLeads} value={s.new_leads} hint={`${t.dashboard.checkins}: ${s.today_checkins}`} icon={UserPlus} href="/leads" />
      </div>

      <Section title={t.dashboard.attention} className="mt-4">
        {!attention.length ? (
          <p className="flex items-center gap-2 text-sm text-muted"><CheckCircle2 className="size-5 text-good" />{t.dashboard.allClear}</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {attention.map(({ n, label, href, icon: Icon, tone }) => (
              <li key={href}>
                <Link href={href} className="flex items-center gap-3 rounded-xl border border-line p-3 hover:border-accent">
                  <span className={`tone-${tone} grid size-9 shrink-0 place-items-center rounded-lg`}><Icon className="size-4" /></span>
                  <span className="min-w-0 flex-1 text-sm font-medium">{label}</span>
                  <span className="font-display text-2xl font-bold tabular-nums">{n}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Section title={t.dashboard.todayTasks} action={<Link href="/tasks" className="text-sm font-semibold text-accent-ink">{t.common.all}</Link>}>
          <TaskList tasks={(tasks.data ?? []) as unknown as TaskRow[]} emptyText={t.dashboard.noTasks} />
        </Section>
        <Section title={t.dashboard.upcoming}>
          {!expiring.data?.length ? <EmptyState icon={CalendarClock} title={t.dashboard.noExpiries} /> : (
            <ul className="divide-y divide-line">
              {expiring.data.map((m) => (
                <li key={m.id} className="flex items-center gap-2 py-2">
                  <Link href={`/members/${m.id}`} className="min-w-0 flex-1 truncate text-sm font-semibold">{m.full_name}</Link>
                  <Badge tone="warn">{daysBetween(today, m.membership_end!)} {t.common.days}</Badge>
                  <a className="btn btn-sm" href={whatsappLink(m.phone)} target="_blank" rel="noreferrer" aria-label={`${t.common.whatsapp} ${m.full_name}`}>
                    <MessageCircle className="size-4" />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section title={t.dashboard.revenueChart}>
          <BarChart tableLabel={t.common.showTable} columns={[t.common.date, t.common.amount]}
            data={months.map((r) => ({
              label: date(r.month, locale, { day: undefined, year: undefined }),
              value: Number(r.amount), text: money(r.amount, locale),
            }))} />
        </Section>
        <Section title={t.dashboard.visitsChart}>
          <BarChart tableLabel={t.common.showTable} columns={[t.common.date, t.attendance.total]}
            data={series.map((r) => ({ label: dayLabel(r.day), axis: String(Number(r.day.slice(8))), value: Number(r.visits), text: String(r.visits) }))} />
        </Section>
      </div>
    </>
  );
}
