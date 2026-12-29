import { saveMember } from "@/app/actions/members";
import { getT } from "@/lib/i18n/server";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";
import { ActionForm, SubmitButton } from "./form";
import { Field } from "./ui";

export type MemberRecord = {
  id: string; full_name: string; phone: string; email: string | null; gender: string | null; dob: string | null;
  address: string | null; emergency_contact: string | null; trainer_id: string | null; language: string;
  whatsapp_opt_in: boolean; referred_by: string | null;
};

export async function MemberForm({ member }: { member?: MemberRecord }) {
  const { t } = await getT();
  const supabase = await db();
  const { data: trainers } = await supabase.from("trainers").select("id, full_name").eq("active", true).order("full_name");
  const referrer = member?.referred_by
    ? (await supabase.from("members").select("member_code").eq("id", member.referred_by).maybeSingle()).data?.member_code
    : "";

  return (
    <ActionForm action={saveMember.bind(null, member?.id ?? null)} keepValues className="grid gap-3 sm:grid-cols-2">
      <Field label={t.common.name}><input className="input" name="full_name" defaultValue={member?.full_name} minLength={2} required /></Field>
      <Field label={t.common.phone}>
        <input className="input" name="phone" type="tel" inputMode="tel" defaultValue={member ? displayPhone(member.phone) : ""} required />
      </Field>
      <Field label={t.members.gender}>
        <select className="input" name="gender" defaultValue={member?.gender ?? ""}>
          <option value="">—</option>
          <option value="male">{t.members.male}</option>
          <option value="female">{t.members.female}</option>
          <option value="other">{t.members.other}</option>
        </select>
      </Field>
      <Field label={t.members.dob}><input className="input" type="date" name="dob" defaultValue={member?.dob ?? ""} /></Field>
      <Field label={`${t.common.email} (${t.common.optional})`}><input className="input" type="email" name="email" defaultValue={member?.email ?? ""} /></Field>
      <Field label={t.members.emergency}><input className="input" name="emergency_contact" defaultValue={member?.emergency_contact ?? ""} /></Field>
      <Field label={t.members.address} className="sm:col-span-2"><input className="input" name="address" defaultValue={member?.address ?? ""} /></Field>
      <Field label={t.members.trainer}>
        <select className="input" name="trainer_id" defaultValue={member?.trainer_id ?? ""}>
          <option value="">{t.members.noTrainer}</option>
          {trainers?.map((x) => <option key={x.id} value={x.id}>{x.full_name}</option>)}
        </select>
      </Field>
      <Field label={t.common.language}>
        <select className="input" name="language" defaultValue={member?.language ?? "en"}>
          <option value="en">{t.common.english}</option>
          <option value="hi">{t.common.hindi}</option>
        </select>
      </Field>
      <Field label={t.members.referredBy}><input className="input" name="referred_code" defaultValue={referrer ?? ""} placeholder="FW-0001" /></Field>
      <label className="flex items-center gap-2.5 text-sm sm:col-span-2">
        <input type="checkbox" name="whatsapp_opt_in" className="size-5 accent-[var(--accent)]" defaultChecked={member?.whatsapp_opt_in} />
        {t.members.consent}
      </label>
      <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
    </ActionForm>
  );
}
