"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createLogin, deleteLogin, resetLogin } from "@/lib/accounts";
import { check, run, type ActionState } from "@/lib/actions";
import { requireRole } from "@/lib/auth";
import { checkbox, fields, name, phone, text, uuid } from "@/lib/forms";
import { fill } from "@/lib/i18n";
import { whatsappLink } from "@/lib/links";
import { displayPhone, normalizePhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

const done = () => revalidatePath("/", "layout");
const clock = z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/);

// ------------------------------------------------------------ trainers

export async function addTrainer(_: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async (t) => {
    const v = z.object({ full_name: name, phone, specialization: text.optional() }).parse(fields(form));
    const login = await createLogin({ phone: v.phone, fullName: v.full_name, role: "trainer" });
    const inserted = await (await db()).from("trainers").insert({ ...v, profile_id: login.userId });
    if (inserted.error) {
      await deleteLogin(login.userId);
      check(inserted);
    }
    done();
    const message = `${displayPhone(v.phone)} / ${login.password}`;
    return {
      ok: true,
      secret: { text: fill(t.members.tempPassword, { password: login.password }), link: whatsappLink(v.phone, message) },
    };
  });
}

export async function trainerPassword(profileId: string, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async (t) => {
    const password = await resetLogin(uuid.parse(profileId));
    return { ok: true, secret: { text: fill(t.members.tempPassword, { password }) } };
  });
}

export async function setTrainerActive(id: string, active: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const supabase = await db();
    const trainer = check(await supabase.from("trainers").update({ active }).eq("id", uuid.parse(id)).select("profile_id").single());
    if (trainer.profile_id) check(await supabase.from("profiles").update({ is_active: active }).eq("id", trainer.profile_id));
    done();
  });
}

// ------------------------------------------------------------ settings

export async function saveSettings(_: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async (t) => {
    const v = z.object({
      gym_name: name, phone: text.optional(), address: text.optional(),
      instagram_url: z.string().url().startsWith("https://").optional(),
      upi_id: z.string().regex(/^[\w.-]{2,}@[A-Za-z][\w.-]+$/).optional(), upi_payee_name: text.optional(),
      app_url: z.string().url().startsWith("http").optional(), admin_whatsapp: text.optional(),
      closing_time: clock, send_window_start: clock, send_window_end: clock,
      daily_message_cap: z.coerce.number().int().min(0).max(10000), max_freeze_days: z.coerce.number().int().min(0).max(365),
      whatsapp_api_enabled: checkbox,
    }).parse(fields(form));
    const admin_whatsapp = v.admin_whatsapp ? normalizePhone(v.admin_whatsapp) : null;
    if (v.admin_whatsapp && !admin_whatsapp) return { ok: false, error: t.errors.badPhone };
    check(await (await db()).from("gym_settings").update({
      ...v, admin_whatsapp,
      phone: v.phone ?? null, address: v.address ?? null, upi_id: v.upi_id ?? null,
      upi_payee_name: v.upi_payee_name ?? null, instagram_url: v.instagram_url ?? null, app_url: v.app_url ? new URL(v.app_url).origin : null,
      updated_at: new Date().toISOString(),
    }).eq("id", 1));
    done();
  });
}

// ------------------------------------------------------------ automations

export async function toggleRule(key: string, enabled: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    check(await (await db()).from("automation_rules").update({ enabled, updated_at: new Date().toISOString() }).eq("key", text.parse(key)));
    done();
  });
}

const count = z.coerce.number().int().min(1).max(365);
const CONFIG: Record<string, z.ZodType<Record<string, unknown>>> = {
  renewal: z.object({
    days_before: z.string().transform((s) => s.split(",").map((x) => Number(x.trim())))
      .pipe(z.array(z.number().int().min(0).max(90)).min(1).max(6)),
  }),
  payment: z.object({ every_days: count, max_reminders: count, task_after_days: count }),
  inactive: z.object({ days: count, send_message: checkbox }),
  lead_followup: z.object({ hours: z.coerce.number().int().min(1).max(720), send_trial_message: checkbox }),
};

export async function saveRule(key: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const input = fields(form);
    const run_time = clock.parse(input.run_time);
    const patch: Record<string, unknown> = { run_time, updated_at: new Date().toISOString() };
    if (CONFIG[key]) patch.config = CONFIG[key].parse(input);
    check(await (await db()).from("automation_rules").update(patch).eq("key", text.parse(key)));
    done();
  });
}

export type PreviewRow = { kind: string; recipient: string; detail: string; status: string };
export type PreviewState = ActionState & { rows?: PreviewRow[] };

export async function previewRule(key: string, _: PreviewState, __: FormData): Promise<PreviewState> {
  await requireRole("admin");
  let rows: PreviewRow[] = [];
  const state = await run(async () => {
    rows = check(await (await db()).rpc("admin_preview_rule", { p_rule: text.parse(key) })) as PreviewRow[];
    return { ok: true };
  });
  return { ...state, rows: rows.slice(0, 100) };
}

export async function runRule(key: string, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async (t) => {
    const result = check(await (await db()).rpc("admin_run_rule", { p_rule: text.parse(key) })) as
      { ok: boolean; matched?: number; created?: number; error?: string };
    done();
    if (!result.ok) return { ok: false, error: result.error };
    return { ok: true, message: fill(t.automations.ran, { created: result.created ?? 0, matched: result.matched ?? 0 }) };
  });
}

export async function saveTemplate(key: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const body = z.string().trim().min(5).max(900);
    const lang = z.string().regex(/^[a-z]{2}(_[A-Z]{2})?$/);
    const v = z.object({
      body_en: body, body_hi: body, wa_name: z.string().regex(/^[a-z0-9_]+$/).max(100).optional(),
      wa_lang_en: lang, wa_lang_hi: lang,
    }).parse(fields(form));
    check(await (await db()).from("message_templates").update({ ...v, wa_name: v.wa_name ?? null }).eq("key", text.parse(key)));
    done();
  });
}

export async function messageAction(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const action = z.enum(["manual_sent", "retry", "cancel"]).parse(form.get("action"));
    check(await (await db()).rpc("admin_message_action", { p_id: uuid.parse(id), p_action: action }));
    done();
  });
}
