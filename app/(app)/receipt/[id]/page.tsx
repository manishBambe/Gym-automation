import { notFound } from "next/navigation";
import { PrintButton } from "@/components/print-button";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, money } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  await requireRole("admin", "member");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { t, locale } = await getT();
  const supabase = await db();
  // RLS returns nothing for another member's receipt.
  const { data: p } = await supabase.from("payments").select("*").eq("id", id).maybeSingle();
  if (!p) notFound();
  const [{ data: m }, { data: ms }, gym] = await Promise.all([
    supabase.from("members").select("full_name, member_code, phone").eq("id", p.member_id).single(),
    supabase.from("membership_balances").select("plan_name, start_date, end_date, total, due").eq("id", p.membership_id).single(),
    supabase.rpc("public_gym_info"),
  ]);

  const g = gym.data as { gym_name: string; address: string | null; phone: string | null } | null;
  const rows: [string, string][] = [
    [t.payments.receipt, p.receipt_no],
    [t.common.date, date(p.paid_on, locale)],
    [t.receipt.receivedFrom, `${m?.full_name} (${m?.member_code}) · ${displayPhone(m?.phone)}`],
    [t.receipt.for, ms?.plan_name ?? ""],
    [t.receipt.period, `${date(ms?.start_date, locale)} – ${date(ms?.end_date, locale)}`],
    [t.payments.method, `${t.payments[p.method as "cash"]}${p.reference ? ` · ${p.reference}` : ""}`],
    [t.members.total, money(ms?.total, locale)],
    [t.receipt.balance, money(ms?.due, locale)],
  ];

  return (
    <>
      <PageHeader title={t.receipt.title}><PrintButton /></PageHeader>
      <div className="card max-w-lg">
        <p className="font-display text-2xl font-bold uppercase">{g?.gym_name}</p>
        <p className="text-sm text-muted">{[g?.address, g?.phone].filter(Boolean).join(" · ")}</p>
        {p.voided_at && <p className="tone-bad mt-3 rounded-xl p-3 text-center font-bold">{t.receipt.voided}</p>}
        <dl className="mt-4 divide-y divide-line text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>
        <div className="mt-4 flex items-end justify-between border-t-2 border-ink pt-3">
          <span className="font-semibold">{t.common.amount}</span>
          <span className={`font-display text-4xl font-bold ${p.voided_at ? "line-through" : ""}`}>{money(p.amount, locale)}</span>
        </div>
        <p className="mt-4 text-center text-sm text-muted">{t.receipt.thanks}</p>
      </div>
    </>
  );
}
