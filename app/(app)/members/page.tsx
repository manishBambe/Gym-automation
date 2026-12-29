import Link from "next/link";
import { Plus, Search, Upload, Users } from "lucide-react";
import { Avatar, Badge, EmptyState, PageHeader, Pager } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, todayIST } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { statusBadge } from "@/lib/member-status";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

const SIZE = 25;
const FILTERS = ["all", "active", "expiring", "expired", "inactive", "none", "archived"] as const;

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 86_400_000).toISOString().slice(0, 10);

export default async function Members({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string }> }) {
  const session = await requireRole("admin", "trainer");
  const { t, locale } = await getT();
  const params = await searchParams;
  const status = FILTERS.find((f) => f === params.status) ?? "all";
  const page = Math.max(1, Number(params.page) || 1);
  const q = (params.q ?? "").replace(/[^\p{L}\p{M}\p{N} +-]/gu, "").trim().slice(0, 60);
  const today = todayIST();
  const supabase = await db();

  let query = supabase.from("members")
    .select("id, full_name, member_code, phone, membership_end, frozen_until, archived_at, last_visit_on")
    .order("full_name").range((page - 1) * SIZE, page * SIZE);
  query = status === "archived" ? query.not("archived_at", "is", null) : query.is("archived_at", null);
  if (status === "active") query = query.gte("membership_end", today);
  if (status === "expiring") query = query.gte("membership_end", today).lte("membership_end", addDays(today, 7));
  if (status === "expired") query = query.lt("membership_end", today);
  if (status === "none") query = query.is("membership_end", null);
  if (status === "inactive") {
    const rule = await supabase.from("automation_rules").select("config").eq("key", "inactive").maybeSingle();
    const cutoff = addDays(today, -Number((rule.data?.config as { days?: number } | null)?.days ?? 7));
    query = query.gte("membership_end", today).is("frozen_until", null).lte("joined_on", cutoff)
      .lt("created_at", `${addDays(cutoff, 1)}T00:00:00+05:30`)
      .or(`last_visit_on.is.null,last_visit_on.lte.${cutoff}`);
  }
  if (q) {
    const digits = q.replace(/\D/g, "");
    query = query.or([`full_name.ilike.%${q}%`, `member_code.ilike.%${q}%`, digits.length >= 3 ? `phone.like.%${digits}%` : ""].filter(Boolean).join(","));
  }
  const { data } = await query;
  const rows = (data ?? []).slice(0, SIZE);

  const label = {
    all: t.common.all, active: t.members.statusActive, expiring: t.members.statusExpiring, expired: t.members.statusExpired,
    inactive: t.common.inactive, none: t.members.statusNone, archived: t.members.statusArchived,
  };

  return (
    <>
      <PageHeader title={t.members.title}>
        {session.role === "admin" && (
          <>
            <Link href="/members/import" className="btn"><Upload className="size-4" />{t.members.import}</Link>
            <Link href="/members/new" className="btn btn-primary"><Plus className="size-4" />{t.members.add}</Link>
          </>
        )}
      </PageHeader>

      <form className="relative mb-3">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input className="input !pl-9" type="search" name="q" defaultValue={q} placeholder={t.members.searchPlaceholder} aria-label={t.common.search} />
        {status !== "all" && <input type="hidden" name="status" value={status} />}
      </form>
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.filter((f) => session.role === "admin" || f !== "archived").map((f) => (
          <Link key={f} href={{ query: { ...(q && { q }), ...(f !== "all" && { status: f }) } }} className={`chip ${status === f ? "chip-on" : ""}`}>{label[f]}</Link>
        ))}
      </div>

      {!rows.length ? (
        <div className="card">
          <EmptyState icon={Users} title={q || status !== "all" ? t.members.noMatch : t.members.empty}
                      hint={q || status !== "all" ? undefined : t.members.emptyHint}>
            {session.role === "admin" && !q && status === "all" && <Link href="/members/new" className="btn btn-primary">{t.members.add}</Link>}
          </EmptyState>
        </div>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {rows.map((m) => {
            const badge = statusBadge(m, t);
            return (
              <li key={m.id}>
                <Link href={`/members/${m.id}`} className="card flex items-center gap-3 !p-3 transition hover:border-accent">
                  <Avatar name={m.full_name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{m.full_name}</span>
                    <span className="block truncate text-xs text-muted">{m.member_code} · {displayPhone(m.phone)}</span>
                  </span>
                  <span className="text-right">
                    <Badge tone={badge.tone}>{badge.label}</Badge>
                    {m.membership_end && <span className="mt-1 block text-xs text-muted">{date(m.membership_end, locale)}</span>}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} hasMore={(data?.length ?? 0) > SIZE} params={{ q: q || undefined, status: status === "all" ? undefined : status }} labels={t.common} />
    </>
  );
}
