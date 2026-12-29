import Link from "next/link";
import { CreditCard } from "lucide-react";
import { Badge, EmptyState, PageHeader, Section } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, money } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export default async function MyPayments() {
  const session = await requireRole("member");
  const { t, locale } = await getT();
  const supabase = await db();
  const id = session.memberId ?? "00000000-0000-0000-0000-000000000000";
  const [{ data: plans }, { data: payments }] = await Promise.all([
    supabase.from("membership_balances").select("*").eq("member_id", id).is("cancelled_at", null).order("start_date", { ascending: false }),
    supabase.from("payments").select("id, receipt_no, amount, method, paid_on, voided_at").eq("member_id", id).order("created_at", { ascending: false }),
  ]);
  return (
    <>
      <PageHeader title={t.payments.title} />
      <ul className="grid gap-3 sm:grid-cols-2">
        {plans?.map((p) => (
          <li key={p.id} className="card">
            <p className="font-display text-xl font-bold uppercase">{p.plan_name}</p>
            <p className="text-sm text-muted">{date(p.start_date, locale)} – {date(p.end_date, locale)}</p>
            <p className="mt-2 text-sm">{t.members.total}: <b>{money(p.total, locale)}</b> · {t.members.paid}: <b>{money(p.paid, locale)}</b></p>
            {p.due > 0
              ? <Link href={`/pay/${p.pay_token}`} className="btn btn-primary btn-sm mt-3">{fill(t.me.payNow, { amount: money(p.due, locale) })}</Link>
              : <p className="mt-2"><Badge tone="good">{t.members.paid}</Badge></p>}
          </li>
        ))}
      </ul>
      <Section title={t.payments.history} className="mt-4">
        {!payments?.length ? <EmptyState icon={CreditCard} title={t.payments.empty} /> : (
          <ul className="divide-y divide-line text-sm">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 py-2.5">
                <Link href={`/receipt/${p.id}`} className="font-semibold text-accent-ink underline">{p.receipt_no}</Link>
                <span className="text-muted">{date(p.paid_on, locale)} · {t.payments[p.method as "cash"]}</span>
                <span className={`font-semibold tabular-nums ${p.voided_at ? "text-muted line-through" : ""}`}>{money(p.amount, locale)}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
