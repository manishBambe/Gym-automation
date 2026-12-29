import { CalendarCheck, CalendarClock, IdCard } from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode";
import { InstagramLink } from "@/components/instagram-link";
import { Badge, EmptyState, Section, Stat } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, daysBetween, money, todayIST } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { statusBadge } from "@/lib/member-status";
import { db } from "@/lib/supabase/server";

export default async function MyCard() {
  const session = await requireRole("member");
  const { t, locale } = await getT();
  if (!session.memberId) return <div className="card"><EmptyState icon={IdCard} title={t.me.notLinked} /></div>;
  const supabase = await db();
  const today = todayIST();
  const [{ data: m }, { data: balances }, visits, { data: gym }] = await Promise.all([
    supabase.from("members").select("*").eq("id", session.memberId).single(),
    supabase.from("membership_balances").select("plan_name, start_date, end_date, due, pay_token, cancelled_at")
      .eq("member_id", session.memberId).order("end_date", { ascending: false }),
    supabase.from("attendance").select("id", { count: "exact", head: true }).eq("member_id", session.memberId).gte("day", `${today.slice(0, 8)}01`),
    supabase.rpc("public_gym_info"),
  ]);
  if (!m) return null;
  const badge = statusBadge(m, t);
  const current = balances?.find((b) => !b.cancelled_at && b.start_date <= today && b.end_date >= today);
  const owing = balances?.filter((b) => Number(b.due) > 0) ?? [];
  const qr = await QRCode.toString(m.qr_token, { type: "svg", margin: 1 });
  const left = m.membership_end ? daysBetween(today, m.membership_end) : null;

  return (
    <div className="mx-auto max-w-md space-y-4">
      <div className="overflow-hidden rounded-3xl bg-black text-white shadow-xl">
        <div className="relative p-5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icons/emblem.png" alt="" width={96} height={96} className="absolute right-3 top-3 size-24" />
          <p className="font-display text-sm font-semibold uppercase tracking-[0.2em] text-white/60">{t.me.card}</p>
          <p className="font-display text-2xl font-bold uppercase">{(gym as { gym_name: string } | null)?.gym_name}</p>
          <p className="mt-4 text-xl font-semibold">{m.full_name}</p>
          <p className="text-sm text-white/60">{m.member_code}{current && ` · ${current.plan_name}`}</p>
          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              <p className="text-xs text-white/60">{t.members.expiresOn}</p>
              <p className="font-display text-2xl font-bold">{date(m.membership_end, locale)}</p>
            </div>
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </div>
        </div>
        <div className="bg-white p-5 text-center text-black">
          <div className="mx-auto w-52" role="img" aria-label="QR" dangerouslySetInnerHTML={{ __html: qr }} />
          <p className="mt-1 text-sm font-medium">{t.me.showAtDesk}</p>
        </div>
      </div>

      {!m.membership_end && <p className="card text-sm text-muted">{t.me.noPlan}</p>}
      {left != null && left <= 7 && <p className="tone-warn rounded-xl p-3 text-sm font-semibold">{t.me.renewHint}</p>}

      {owing.map((b) => (
        <Link key={b.pay_token} href={`/pay/${b.pay_token}`} className="btn btn-primary w-full">
          {fill(t.me.payNow, { amount: money(b.due, locale) })}
        </Link>
      ))}

      <div className="grid grid-cols-2 gap-3">
        <Stat label={t.me.visitsMonth} value={visits.count ?? 0} icon={CalendarCheck} href="/me/attendance" tone="good" />
        <Stat label={t.members.lastVisit} value={<span className="text-xl">{m.last_visit_on ? date(m.last_visit_on, locale, { year: undefined }) : t.members.never}</span>} icon={CalendarClock} />
      </div>

      {m.trainer_id && <TrainerCard id={m.trainer_id} />}
      <p className="text-center">
        <InstagramLink url={(gym as { instagram_url: string | null } | null)?.instagram_url} className="text-muted" />
      </p>
    </div>
  );

  async function TrainerCard({ id }: { id: string }) {
    const { data } = await supabase.from("trainers").select("full_name, phone").eq("id", id).maybeSingle();
    if (!data) return null;
    return (
      <Section title={t.members.trainer}>
        <p className="flex items-center justify-between gap-2 text-sm font-semibold">
          {data.full_name}
          {data.phone && <a className="btn btn-sm" href={`tel:+${data.phone}`}>{t.common.call}</a>}
        </p>
      </Section>
    );
  }
}
