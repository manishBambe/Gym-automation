import { Download, Gift } from "lucide-react";
import { setReferralReward } from "@/app/actions/gym";
import { ActionForm, SubmitButton } from "@/components/form";
import { LEAD_STATUSES } from "@/components/lead-forms";
import { Badge, EmptyState, PageHeader, Section } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, dateTime } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export default async function Reports() {
  await requireRole("admin");
  const { t, locale } = await getT();
  const supabase = await db();
  const [{ data: leads }, { data: referrals }, { data: audit }] = await Promise.all([
    supabase.from("leads").select("status"),
    supabase.from("referrals").select("id, referred_name, status, created_at, reward_note, members!referrals_referrer_id_fkey(full_name)")
      .order("created_at", { ascending: false }).limit(100),
    supabase.from("audit_log").select("id, action, details, at").order("at", { ascending: false }).limit(50),
  ]);
  const total = leads?.length ?? 0;
  const counts = LEAD_STATUSES.map((s) => ({ s, n: leads?.filter((l) => l.status === s).length ?? 0 }));
  const converted = counts.find((c) => c.s === "converted")!.n;

  return (
    <>
      <PageHeader title={t.reports.title}>
        <a className="btn" href="/export/members"><Download className="size-4" />{t.reports.exportMembers}</a>
        <a className="btn" href="/export/payments"><Download className="size-4" />{t.reports.exportPayments}</a>
      </PageHeader>

      <Section title={t.reports.funnel}>
        <p className="mb-3 text-sm text-muted">{fill(t.reports.conversionRate, { rate: total ? Math.round((converted / total) * 100) : 0 })}</p>
        <ul className="space-y-2">
          {counts.map(({ s, n }) => (
            <li key={s} className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-2 text-sm">
              <span className="text-muted">{t.leads.statuses[s]}</span>
              <span className="h-3"><span className="block h-full rounded-r bg-accent" style={{ width: total ? `${(n / total) * 100}%` : 0 }} /></span>
              <span className="text-right font-semibold tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t.reports.referrals} className="mt-4">
        {!referrals?.length ? <EmptyState icon={Gift} title={t.reports.noReferrals} /> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>{t.reports.friend}</th><th>{t.reports.referrer}</th><th>{t.common.date}</th><th>{t.common.status}</th><th>{t.reports.reward}</th></tr></thead>
              <tbody>
                {referrals.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.referred_name}</td>
                    <td>{(r.members as unknown as { full_name: string } | null)?.full_name}</td>
                    <td className="whitespace-nowrap">{date(r.created_at, locale)}</td>
                    <td><Badge tone={r.status === "converted" ? "good" : r.status === "lost" ? "bad" : "warn"}>{t.reports[r.status as "pending"]}</Badge></td>
                    <td>
                      <ActionForm action={setReferralReward.bind(null, r.id)} keepValues className="flex min-w-52 gap-1">
                        <input className="input !min-h-8" name="reward_note" defaultValue={r.reward_note ?? ""} aria-label={t.reports.reward} />
                        <SubmitButton className="btn btn-sm">{t.common.save}</SubmitButton>
                      </ActionForm>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={t.reports.audit} className="mt-4">
        {!audit?.length ? <p className="text-sm text-muted">{t.reports.noAudit}</p> : (
          <ul className="divide-y divide-line text-sm">
            {audit.map((a) => {
              const d = a.details as { receipt?: string; amount?: number; reason?: string };
              return (
                <li key={a.id} className="flex flex-wrap justify-between gap-2 py-2">
                  <span><b>{t.reports.auditActions[a.action as "payment_voided"] ?? a.action}</b> <span className="text-muted">{[d.receipt, d.amount && `₹${d.amount}`, d.reason].filter(Boolean).join(" · ")}</span></span>
                  <span className="text-muted">{dateTime(a.at, locale)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </>
  );
}
