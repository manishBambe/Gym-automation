import Link from "next/link";
import { Play, Settings2 } from "lucide-react";
import { runRule, saveRule, saveTemplate, toggleRule } from "@/app/actions/admin";
import { ActionForm, Modal, SubmitButton } from "@/components/form";
import { RulePreview } from "@/components/rule-preview";
import { Badge, Field, PageHeader, Section } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, dateTime } from "@/lib/format";
import type { Dictionary } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

type Rule = { key: string; enabled: boolean; config: Record<string, unknown>; run_time: string; last_run_on: string | null };
type Template = {
  key: string; title_en: string; title_hi: string; body_en: string; body_hi: string; variables: string[];
  wa_name: string | null; wa_lang_en: string; wa_lang_hi: string; category: string;
};
const ORDER = ["renewal", "payment", "inactive", "lead_followup", "welcome", "birthday", "referral_thanks", "daily_summary"] as const;

function ConfigFields({ rule, t }: { rule: Rule; t: Dictionary }) {
  const num = (name: string, label: string) => (
    <Field label={label}><input className="input" type="number" name={name} min={1} defaultValue={Number(rule.config[name])} required /></Field>
  );
  const flag = (name: string, label: string) => (
    <label className="flex items-center gap-2 text-sm sm:col-span-2">
      <input type="checkbox" name={name} className="size-5 accent-[var(--accent)]" defaultChecked={Boolean(rule.config[name])} />{label}
    </label>
  );
  if (rule.key === "renewal")
    return (
      <Field label={t.automations.daysBefore}>
        <input className="input" name="days_before" defaultValue={(rule.config.days_before as number[] | undefined)?.join(", ")} required />
      </Field>
    );
  if (rule.key === "payment")
    return <>{num("every_days", t.automations.everyDays)}{num("max_reminders", t.automations.maxReminders)}{num("task_after_days", t.automations.taskAfter)}</>;
  if (rule.key === "inactive") return <>{num("days", t.automations.inactiveDays)}{flag("send_message", t.automations.sendMessage)}</>;
  if (rule.key === "lead_followup") return <>{num("hours", t.automations.leadHours)}{flag("send_trial_message", t.automations.trialMessage)}</>;
  return null;
}

export default async function Automations() {
  await requireRole("admin");
  const { t, locale } = await getT();
  const supabase = await db();
  const [{ data: rules }, { data: templates }, { data: logs }, { data: settings }] = await Promise.all([
    supabase.from("automation_rules").select("*"),
    supabase.from("message_templates").select("*").order("key"),
    supabase.from("automation_logs").select("*").order("started_at", { ascending: false }).limit(30),
    supabase.from("gym_settings").select("whatsapp_api_enabled").single(),
  ]);
  const byKey = new Map((rules as Rule[] | null)?.map((r) => [r.key, r]));

  return (
    <>
      <PageHeader title={t.automations.title} subtitle={t.automations.help} />
      {!settings?.whatsapp_api_enabled && (
        <p className="tone-warn mb-4 rounded-xl px-4 py-3 text-sm font-medium">
          {t.messages.apiOff} <Link href="/settings" className="underline">{t.nav.settings}</Link>
        </p>
      )}
      <ul className="grid gap-3 lg:grid-cols-2">
        {ORDER.map((key) => {
          const r = byKey.get(key);
          if (!r) return null;
          return (
            <li key={key} className="card">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold uppercase">{t.automations.rules[key].name}</h2>
                  <p className="text-sm text-muted">{t.automations.rules[key].desc}</p>
                </div>
                <ActionForm action={toggleRule.bind(null, key, !r.enabled)}>
                  <SubmitButton className={`btn btn-sm !rounded-full ${r.enabled ? "!border-good !bg-good-soft !text-good" : ""}`}>
                    {r.enabled ? t.automations.enabled : t.automations.disabled}
                  </SubmitButton>
                </ActionForm>
              </div>
              <p className="mt-2 text-xs text-muted">
                {t.automations.runTime}: {r.run_time.slice(0, 5)} · {t.automations.lastRun}: {r.last_run_on ? date(r.last_run_on, locale) : "—"}
              </p>
              <div className="mt-3 flex flex-wrap items-start gap-2">
                <RulePreview ruleKey={key} />
                <ActionForm action={runRule.bind(null, key)}>
                  <SubmitButton className="btn btn-sm"><Play className="size-4" />{t.automations.runNow}</SubmitButton>
                </ActionForm>
                <Modal label={t.common.edit} title={t.automations.rules[key].name} className="btn btn-sm" icon={<Settings2 className="size-4" />}>
                  <ActionForm action={saveRule.bind(null, key)} keepValues className="grid gap-3 sm:grid-cols-2">
                    <Field label={t.automations.runTime}><input className="input" type="time" name="run_time" defaultValue={r.run_time.slice(0, 5)} required /></Field>
                    <ConfigFields rule={r} t={t} />
                    <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
                  </ActionForm>
                </Modal>
              </div>
            </li>
          );
        })}
      </ul>

      <Section title={t.automations.templates} className="mt-5">
        <p className="mb-3 text-sm text-muted">{t.automations.templateHelp}</p>
        <ul className="divide-y divide-line">
          {(templates as Template[] | null)?.map((x) => (
            <li key={x.key} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <b className="block text-sm">{locale === "hi" ? x.title_hi : x.title_en}</b>
                <span className="block truncate text-xs text-muted">{locale === "hi" ? x.body_hi : x.body_en}</span>
              </span>
              <Modal label={t.common.edit} title={locale === "hi" ? x.title_hi : x.title_en} className="btn btn-sm">
                <ActionForm action={saveTemplate.bind(null, x.key)} keepValues className="grid gap-3 sm:grid-cols-2">
                  <p className="tone-neutral rounded-xl p-3 text-xs sm:col-span-2">
                    {t.automations.order}: {x.variables.map((v, i) => `{{${i + 1}}} = ${v}`).join(",  ")} · {x.category}
                  </p>
                  <Field label={t.automations.bodyEn} className="sm:col-span-2"><textarea className="input" name="body_en" rows={3} defaultValue={x.body_en} required /></Field>
                  <Field label={t.automations.bodyHi} className="sm:col-span-2"><textarea className="input" name="body_hi" rows={3} defaultValue={x.body_hi} required /></Field>
                  <Field label={t.automations.waName} className="sm:col-span-2"><input className="input" name="wa_name" defaultValue={x.wa_name ?? ""} /></Field>
                  <Field label={t.automations.langEn}><input className="input" name="wa_lang_en" defaultValue={x.wa_lang_en} required /></Field>
                  <Field label={t.automations.langHi}><input className="input" name="wa_lang_hi" defaultValue={x.wa_lang_hi} required /></Field>
                  <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
                </ActionForm>
              </Modal>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t.automations.logs} className="mt-4">
        {!logs?.length ? <p className="text-sm text-muted">{t.automations.noLogs}</p> : (
          <div className="overflow-x-auto">
            <table className="table">
              <thead><tr><th>{t.common.date}</th><th>{t.nav.automations}</th><th>{t.automations.trigger}</th><th>{t.automations.matched}</th><th>{t.automations.created}</th><th>{t.common.status}</th></tr></thead>
              <tbody>
                {logs.map((l) => (
                  <tr key={l.id}>
                    <td className="whitespace-nowrap">{dateTime(l.started_at, locale)}</td>
                    <td>{t.automations.rules[l.rule_key as "welcome"]?.name ?? l.rule_key}</td>
                    <td>{t.automations.triggers[l.trigger as "schedule"]}</td>
                    <td className="tabular-nums">{l.matched}</td>
                    <td className="tabular-nums">{l.created}</td>
                    <td>{l.ok ? <Badge tone="good">{t.automations.ok}</Badge> : <><Badge tone="bad">{t.automations.error}</Badge> <span className="text-xs">{l.error}</span></>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </>
  );
}
