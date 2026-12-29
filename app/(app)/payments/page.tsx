import Link from "next/link";
import { CreditCard, Download, MessageCircle } from "lucide-react";
import { voidPayment } from "@/app/actions/members";
import { ActionForm, Modal, SubmitButton } from "@/components/form";
import { Badge, EmptyState, Field, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, money, todayIST } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { whatsappLink } from "@/lib/links";
import { db } from "@/lib/supabase/server";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
type Person = { full_name: string; member_code: string; phone: string };

export default async function Payments({ searchParams }: { searchParams: Promise<{ view?: string; from?: string; to?: string }> }) {
  await requireRole("admin");
  const { t, locale } = await getT();
  const params = await searchParams;
  const dues = params.view === "dues";
  const today = todayIST();
  const from = ISO.test(params.from ?? "") ? params.from! : `${today.slice(0, 8)}01`;
  const to = ISO.test(params.to ?? "") ? params.to! : today;
  const supabase = await db();

  const header = (
    <>
      <PageHeader title={t.payments.title}>
        <a className="btn" href="/export/payments"><Download className="size-4" />{t.common.download}</a>
      </PageHeader>
      <div className="mb-4 flex gap-2">
        <Link href="/payments" className={`chip ${!dues ? "chip-on" : ""}`}>{t.payments.history}</Link>
        <Link href="/payments?view=dues" className={`chip ${dues ? "chip-on" : ""}`}>{t.payments.dues}</Link>
      </div>
    </>
  );

  if (dues) {
    const [{ data }, settings] = await Promise.all([
      supabase.from("membership_balances")
        .select("id, plan_name, total, paid, due, pay_token, member_id, start_date").gt("due", 0).order("start_date").limit(300),
      supabase.from("gym_settings").select("gym_name, app_url").single(),
    ]);
    const ids = [...new Set((data ?? []).map((x) => x.member_id))];
    const people = ids.length
      ? (await supabase.from("members").select("id, full_name, member_code, phone").in("id", ids)).data ?? []
      : [];
    const by = new Map(people.map((p) => [p.id, p]));
    return (
      <>
        {header}
        {!data?.length ? <div className="card"><EmptyState icon={CreditCard} title={t.payments.noDues} /></div> : (
          <ul className="grid gap-2 md:grid-cols-2">
            {data.map((d) => {
              const m = by.get(d.member_id);
              if (!m) return null;
              const link = settings.data?.app_url ? `${settings.data.app_url}/pay/${d.pay_token}` : "";
              const text = fill(t.payments.reminderText, { name: m.full_name, amount: String(d.due), gym: settings.data?.gym_name ?? "", link });
              return (
                <li key={d.id} className="card flex items-center gap-3 !p-3">
                  <Link href={`/members/${d.member_id}`} className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{m.full_name}</span>
                    <span className="block text-xs text-muted">{d.plan_name} · {date(d.start_date, locale)}</span>
                  </Link>
                  <span className="font-display text-xl font-bold tabular-nums text-warn">{money(d.due, locale)}</span>
                  <a className="btn btn-sm" href={whatsappLink(m.phone, text)} target="_blank" rel="noreferrer">
                    <MessageCircle className="size-4" />{t.payments.remind}
                  </a>
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }

  const { data } = await supabase.from("payments")
    .select("id, receipt_no, amount, method, reference, paid_on, voided_at, void_reason, member_id, members(full_name, member_code, phone)")
    .gte("paid_on", from).lte("paid_on", to).order("paid_on", { ascending: false }).order("created_at", { ascending: false }).limit(500);
  const total = (data ?? []).filter((p) => !p.voided_at).reduce((sum, p) => sum + Number(p.amount), 0);

  return (
    <>
      {header}
      <form className="mb-4 flex flex-wrap items-end gap-2">
        <Field label={t.payments.from}><input className="input" type="date" name="from" defaultValue={from} /></Field>
        <Field label={t.payments.to}><input className="input" type="date" name="to" defaultValue={to} /></Field>
        <button className="btn">{t.common.filter}</button>
        <p className="ml-auto text-right">
          <span className="label">{t.payments.thisPeriod}</span>
          <span className="font-display text-3xl font-bold tabular-nums">{money(total, locale)}</span>
        </p>
      </form>
      {!data?.length ? <div className="card"><EmptyState icon={CreditCard} title={t.payments.empty} /></div> : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>{t.payments.receipt}</th><th>{t.payments.member}</th><th>{t.payments.receivedOn}</th><th>{t.payments.method}</th><th>{t.common.amount}</th><th /></tr>
            </thead>
            <tbody>
              {data.map((p) => {
                const m = p.members as unknown as Person | null;
                return (
                  <tr key={p.id}>
                    <td><Link className="font-semibold text-accent-ink underline" href={`/receipt/${p.id}`}>{p.receipt_no}</Link></td>
                    <td className="whitespace-nowrap"><Link href={`/members/${p.member_id}`}>{m?.full_name}</Link></td>
                    <td className="whitespace-nowrap">{date(p.paid_on, locale)}</td>
                    <td>{t.payments[p.method as "cash"]}{p.reference && <span className="block text-xs text-muted">{p.reference}</span>}</td>
                    <td className={`font-semibold tabular-nums ${p.voided_at ? "text-muted line-through" : ""}`}>{money(p.amount, locale)}</td>
                    <td className="text-right">
                      {p.voided_at ? <span title={p.void_reason ?? ""}><Badge tone="bad">{t.payments.voided}</Badge></span> : (
                        <Modal label={t.payments.void} title={t.payments.voidTitle} className="btn btn-sm btn-danger">
                          <p className="mb-3 text-sm text-muted">{t.payments.voidHelp}</p>
                          <ActionForm action={voidPayment.bind(null, p.id)} className="space-y-3">
                            <Field label={t.common.reason}><input className="input" name="reason" required minLength={3} /></Field>
                            <SubmitButton className="btn btn-danger">{t.payments.void}</SubmitButton>
                          </ActionForm>
                        </Modal>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
