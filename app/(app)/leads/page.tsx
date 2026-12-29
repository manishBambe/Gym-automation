import Link from "next/link";
import { MessageCircle, Phone, Plus, UserPlus } from "lucide-react";
import { addLead } from "@/app/actions/gym";
import { ActionForm, Modal, SubmitButton } from "@/components/form";
import { LEAD_STATUSES, LeadActions, type Lead } from "@/components/lead-forms";
import { Badge, EmptyState, Field, PageHeader, type Tone } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { whatsappLink } from "@/lib/links";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

const TONE: Record<string, Tone> = { new: "warn", contacted: "neutral", interested: "warn", trial: "warn", converted: "good", lost: "bad" };

export default async function Leads({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const session = await requireRole("admin", "trainer");
  const { t, locale } = await getT();
  const wanted = (await searchParams).status;
  const status = LEAD_STATUSES.find((s) => s === wanted);
  const supabase = await db();
  let query = supabase.from("leads").select("*").order("created_at", { ascending: false }).limit(200);
  if (status) query = query.eq("status", status);
  const [{ data: leads }, { data: all }, { data: trainers }] = await Promise.all([
    query,
    supabase.from("leads").select("status"),
    supabase.from("trainers").select("id, full_name").eq("active", true),
  ]);
  const count = (s: string) => all?.filter((x) => x.status === s).length ?? 0;

  return (
    <>
      <PageHeader title={t.leads.title}>
        {session.role === "admin" && (
          <Modal label={t.leads.add} title={t.leads.add} className="btn btn-primary" icon={<Plus className="size-4" />}>
            <ActionForm action={addLead} className="grid gap-3 sm:grid-cols-2">
              <Field label={t.common.name}><input className="input" name="full_name" required minLength={2} /></Field>
              <Field label={t.common.phone}><input className="input" name="phone" type="tel" inputMode="tel" required /></Field>
              <Field label={t.leads.source}>
                <select className="input" name="source">
                  {Object.entries(t.leads.sources).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label={t.leads.interest}><input className="input" name="interest" /></Field>
              <Field label={t.leads.assigned}>
                <select className="input" name="trainer_id">
                  <option value="">{t.common.none}</option>
                  {trainers?.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
                </select>
              </Field>
              <Field label={t.common.language}>
                <select className="input" name="language"><option value="en">{t.common.english}</option><option value="hi">{t.common.hindi}</option></select>
              </Field>
              <Field label={t.leads.referredBy}><input className="input" name="referred_code" placeholder="FW-0001" /></Field>
              <Field label={t.common.notes}><input className="input" name="notes" /></Field>
              <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
                <input type="checkbox" name="whatsapp_opt_in" className="size-5 accent-[var(--accent)]" />{t.leads.consent}
              </label>
              <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
            </ActionForm>
          </Modal>
        )}
      </PageHeader>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <Link href="/leads" className={`chip ${!status ? "chip-on" : ""}`}>{t.common.all} {all?.length ?? 0}</Link>
        {LEAD_STATUSES.map((s) => (
          <Link key={s} href={{ query: { status: s } }} className={`chip ${status === s ? "chip-on" : ""}`}>{t.leads.statuses[s]} {count(s)}</Link>
        ))}
      </div>

      {!leads?.length ? (
        <div className="card"><EmptyState icon={UserPlus} title={t.leads.empty} hint={t.leads.emptyHint} /></div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {(leads as Lead[]).map((l) => (
            <li key={l.id} className="card">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/leads/${l.id}`} className="block truncate font-semibold hover:text-accent-ink">{l.full_name}</Link>
                  <p className="text-xs text-muted">
                    {displayPhone(l.phone)} · {t.leads.sources[(l.source ?? "other") as "other"]} · {date(l.created_at, locale)}
                  </p>
                </div>
                <Badge tone={TONE[l.status]}>{t.leads.statuses[l.status]}</Badge>
              </div>
              {l.interest && <p className="mt-2 text-sm">{l.interest}</p>}
              {l.next_followup_on && <p className="mt-1 text-xs text-muted">{t.leads.nextFollowup}: {date(l.next_followup_on, locale)}</p>}
              <div className="mt-3 flex flex-wrap gap-2">
                <a className="btn btn-sm" href={`tel:+${l.phone}`}><Phone className="size-4" />{t.common.call}</a>
                <a className="btn btn-sm" href={whatsappLink(l.phone)} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />WhatsApp</a>
                <LeadActions lead={l} role={session.role} trainers={trainers ?? []} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
