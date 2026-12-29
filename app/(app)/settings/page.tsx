import { saveSettings } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field, PageHeader, Section } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

export default async function Settings() {
  await requireRole("admin");
  const { t } = await getT();
  const { data: s } = await (await db()).from("gym_settings").select("*").single();
  if (!s) return null;
  const hm = (v: string) => v.slice(0, 5);

  return (
    <>
      <PageHeader title={t.settings.title} />
      <ActionForm action={saveSettings} keepValues className="max-w-3xl space-y-4">
        <Section title={t.settings.gym}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.settings.gymName}><input className="input" name="gym_name" defaultValue={s.gym_name} required /></Field>
            <Field label={t.common.phone}><input className="input" name="phone" defaultValue={s.phone ?? ""} /></Field>
            <Field label={t.settings.address} className="sm:col-span-2"><input className="input" name="address" defaultValue={s.address ?? ""} /></Field>
            <Field label="Instagram" className="sm:col-span-2"><input className="input" type="url" name="instagram_url" defaultValue={s.instagram_url ?? ""} placeholder="https://" /></Field>
            <Field label={t.settings.upiId}><input className="input" name="upi_id" defaultValue={s.upi_id ?? ""} placeholder="name@bank" /></Field>
            <Field label={t.settings.payee}><input className="input" name="upi_payee_name" defaultValue={s.upi_payee_name ?? ""} /></Field>
            <Field label={t.settings.appUrl} className="sm:col-span-2"><input className="input" type="url" name="app_url" defaultValue={s.app_url ?? ""} placeholder="https://" /></Field>
            <Field label={t.settings.closing}><input className="input" type="time" name="closing_time" defaultValue={hm(s.closing_time)} required /></Field>
            <Field label={t.settings.maxFreeze}><input className="input" type="number" name="max_freeze_days" min={0} max={365} defaultValue={s.max_freeze_days} required /></Field>
          </div>
        </Section>
        <Section title={t.settings.messaging}>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={t.settings.adminWa} className="sm:col-span-2">
              <input className="input" name="admin_whatsapp" type="tel" defaultValue={s.admin_whatsapp ? displayPhone(s.admin_whatsapp) : ""} />
            </Field>
            <Field label={t.settings.windowStart}><input className="input" type="time" name="send_window_start" defaultValue={hm(s.send_window_start)} required /></Field>
            <Field label={t.settings.windowEnd}><input className="input" type="time" name="send_window_end" defaultValue={hm(s.send_window_end)} required /></Field>
            <Field label={t.settings.cap}><input className="input" type="number" name="daily_message_cap" min={0} max={10000} defaultValue={s.daily_message_cap} required /></Field>
            <label className="flex items-start gap-2.5 text-sm sm:col-span-2">
              <input type="checkbox" name="whatsapp_api_enabled" className="mt-0.5 size-5 accent-[var(--accent)]" defaultChecked={s.whatsapp_api_enabled} />
              <span><b>{t.settings.api}</b><span className="block text-muted">{t.settings.apiHelp}</span></span>
            </label>
          </div>
        </Section>
        <SubmitButton>{t.common.save}</SubmitButton>
      </ActionForm>
    </>
  );
}
