import { convertLead, updateLead } from "@/app/actions/gym";
import { getT } from "@/lib/i18n/server";
import type { Role } from "@/lib/auth";
import { ActionForm, Modal, SubmitButton } from "./form";
import { Field } from "./ui";

export const LEAD_STATUSES = ["new", "contacted", "interested", "trial", "converted", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export type Lead = {
  id: string; full_name: string; phone: string; source: string | null; interest: string | null; status: LeadStatus;
  trainer_id: string | null; trial_date: string | null; trial_attended: boolean | null; next_followup_on: string | null;
  lost_reason: string | null; notes: string | null; member_id: string | null; created_at: string;
};

export async function LeadActions({ lead, role, trainers }: { lead: Lead; role: Role; trainers: { id: string; full_name: string }[] }) {
  const { t } = await getT();
  return (
    <div className="flex flex-wrap gap-2">
      <Modal label={t.common.edit} title={lead.full_name} className="btn btn-sm">
        <ActionForm action={updateLead.bind(null, lead.id)} keepValues className="grid gap-3 sm:grid-cols-2">
          <Field label={t.common.status}>
            <select className="input" name="status" defaultValue={lead.status}>
              {LEAD_STATUSES.filter((s) => s !== "converted" || lead.status === "converted").map((s) => (
                <option key={s} value={s}>{t.leads.statuses[s]}</option>
              ))}
            </select>
          </Field>
          <Field label={t.leads.nextFollowup}><input className="input" type="date" name="next_followup_on" defaultValue={lead.next_followup_on ?? ""} /></Field>
          <Field label={t.leads.trialDate}><input className="input" type="date" name="trial_date" defaultValue={lead.trial_date ?? ""} /></Field>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="trial_attended" className="size-5 accent-[var(--accent)]" defaultChecked={lead.trial_attended ?? false} />
            {t.leads.trialAttended}
          </label>
          {role === "admin" && (
            <Field label={t.leads.assigned} className="sm:col-span-2">
              <select className="input" name="trainer_id" defaultValue={lead.trainer_id ?? ""}>
                <option value="">{t.common.none}</option>
                {trainers.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
              </select>
            </Field>
          )}
          <Field label={t.leads.lostReason} className="sm:col-span-2"><input className="input" name="lost_reason" defaultValue={lead.lost_reason ?? ""} /></Field>
          <Field label={t.common.notes} className="sm:col-span-2"><textarea className="input" name="notes" rows={3} defaultValue={lead.notes ?? ""} /></Field>
          <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
        </ActionForm>
      </Modal>
      {role === "admin" && !lead.member_id && (
        <ActionForm action={convertLead.bind(null, lead.id)}>
          <SubmitButton className="btn btn-sm btn-primary">{t.leads.convert}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
