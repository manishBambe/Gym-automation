import Link from "next/link";
import { notFound } from "next/navigation";
import { LeadActions, type Lead } from "@/components/lead-forms";
import { Badge, PageHeader, Section } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, dateTime } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireRole("admin", "trainer");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { t, locale } = await getT();
  const supabase = await db();
  const { data: lead } = await supabase.from("leads").select("*").eq("id", id).maybeSingle<Lead>();
  if (!lead) notFound();
  const [{ data: history }, { data: trainers }] = await Promise.all([
    supabase.from("lead_history").select("id, from_status, to_status, changed_at").eq("lead_id", id).order("changed_at", { ascending: false }),
    supabase.from("trainers").select("id, full_name").eq("active", true),
  ]);

  return (
    <>
      <PageHeader title={lead.full_name} subtitle={displayPhone(lead.phone)}>
        <Badge tone="accent">{t.leads.statuses[lead.status]}</Badge>
        {lead.member_id && <Link className="btn btn-sm" href={`/members/${lead.member_id}`}>{t.leads.member}</Link>}
        <LeadActions lead={lead} role={session.role} trainers={trainers ?? []} />
      </PageHeader>
      {(lead.notes || lead.lost_reason) && (
        <div className="card mb-4 text-sm">
          {lead.notes && <p>{lead.notes}</p>}
          {lead.lost_reason && <p className="text-muted">{t.leads.lostReason} {lead.lost_reason}</p>}
        </div>
      )}
      <Section title={t.leads.history}>
        <ul className="divide-y divide-line text-sm">
          {history?.map((h) => (
            <li key={h.id} className="flex justify-between gap-3 py-2">
              <span>
                {h.from_status && <span className="text-muted">{t.leads.statuses[h.from_status as "new"]} → </span>}
                <b>{t.leads.statuses[h.to_status as "new"]}</b>
              </span>
              <span className="text-muted">{h.from_status ? dateTime(h.changed_at, locale) : date(h.changed_at, locale)}</span>
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
