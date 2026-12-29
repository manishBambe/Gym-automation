"use server";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { changeLoginPhone, createLogin, resetLogin } from "@/lib/accounts";
import { check, run, UserError, type ActionState } from "@/lib/actions";
import { requireRole } from "@/lib/auth";
import { parseCsv, parseDate } from "@/lib/csv";
import { amount, checkbox, fields, isoDate, name, phone, text, uuid } from "@/lib/forms";
import { fill } from "@/lib/i18n";
import { whatsappLink } from "@/lib/links";
import { displayPhone, normalizePhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

const done = () => revalidatePath("/", "layout");
const method = z.enum(["cash", "upi", "online"]);

const memberSchema = z.object({
  full_name: name,
  phone,
  email: z.string().email().optional(),
  gender: z.enum(["male", "female", "other"]).optional(),
  dob: isoDate.optional(),
  address: text.optional(),
  emergency_contact: text.optional(),
  trainer_id: uuid.optional(),
  language: z.enum(["en", "hi"]).default("en"),
  whatsapp_opt_in: checkbox,
  referred_code: text.optional(),
});

export async function saveMember(id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const { referred_code, ...input } = memberSchema.parse(fields(form));
    const supabase = await db();

    let referred_by: string | null = null;
    if (referred_code) {
      const { data } = await supabase.from("members").select("id").ilike("member_code", referred_code.replace(/[%_\\]/g, "")).maybeSingle();
      if (!data) throw new UserError("memberCode");
      referred_by = data.id;
    }
    // Cleared fields must be written as NULL, not skipped.
    const row = {
      ...input,
      email: input.email ?? null, gender: input.gender ?? null, dob: input.dob ?? null,
      address: input.address ?? null, emergency_contact: input.emergency_contact ?? null,
      trainer_id: input.trainer_id ?? null, referred_by,
    };

    if (!id) {
      const created = check(await supabase.from("members").insert(row).select("id").single());
      done();
      redirect(`/members/${created.id}`);
    }
    uuid.parse(id);
    const before = check(await supabase.from("members").select("phone, profile_id").eq("id", id).single());
    if (before.profile_id && before.phone !== row.phone) await changeLoginPhone(before.profile_id, row.phone);
    check(await supabase.from("members").update(row).eq("id", id));
    done();
  });
}

export async function setArchived(id: string, archived: boolean, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const supabase = await db();
    const member = check(await supabase.from("members")
      .update({ archived_at: archived ? new Date().toISOString() : null })
      .eq("id", uuid.parse(id)).select("profile_id").single());
    // An archived member loses portal access as well.
    if (member.profile_id) check(await supabase.from("profiles").update({ is_active: !archived }).eq("id", member.profile_id));
    done();
  });
}

export async function addMembership(memberId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const v = z.object({
      plan_id: uuid, start_date: isoDate.optional(), discount: amount.default(0), paid: amount.default(0),
      method: method.default("cash"), reference: text.optional(),
    }).parse(fields(form));
    check(await (await db()).rpc("add_membership", {
      p_member: uuid.parse(memberId), p_plan: v.plan_id, p_start: v.start_date ?? null, p_discount: v.discount,
      p_paid: v.paid, p_method: v.method, p_reference: v.reference ?? null,
    }));
    done();
  });
}

export async function recordPayment(membershipId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const v = z.object({ amount, method, reference: text.optional(), paid_on: isoDate.optional() }).parse(fields(form));
    check(await (await db()).rpc("record_payment", {
      p_membership: uuid.parse(membershipId), p_amount: v.amount, p_method: v.method,
      p_reference: v.reference ?? null, p_paid_on: v.paid_on ?? null,
    }));
    done();
  });
}

export async function voidPayment(paymentId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    check(await (await db()).rpc("void_payment", { p_payment: uuid.parse(paymentId), p_reason: String(form.get("reason") ?? "") }));
    done();
  });
}

export async function freezeMembership(membershipId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const v = z.object({ start: isoDate.optional(), days: z.coerce.number().int().positive(), reason: text.optional() }).parse(fields(form));
    check(await (await db()).rpc("freeze_membership", {
      p_membership: uuid.parse(membershipId), p_start: v.start ?? null, p_days: v.days, p_reason: v.reason ?? null,
    }));
    done();
  });
}

export async function endFreeze(freezeId: string, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    check(await (await db()).rpc("end_freeze", { p_freeze: uuid.parse(freezeId) }));
    done();
  });
}

export async function cancelMembership(membershipId: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    check(await (await db()).rpc("cancel_membership", { p_membership: uuid.parse(membershipId), p_reason: String(form.get("reason") ?? "") }));
    done();
  });
}

export async function addNote(memberId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireRole("admin");
  return run(async () => {
    const note = text.min(1).parse(String(form.get("note") ?? ""));
    check(await (await db()).from("member_events").insert({ member_id: uuid.parse(memberId), kind: "note", details: { note }, actor: session.userId }));
    done();
  });
}

/** Creates the portal login, or resets its password if one exists. The password is shown only once. */
export async function memberLogin(memberId: string, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async (t) => {
    const supabase = await db();
    const m = check(await supabase.from("members").select("id, full_name, phone, profile_id").eq("id", uuid.parse(memberId)).single());
    let password: string;
    if (m.profile_id) password = await resetLogin(m.profile_id);
    else {
      const login = await createLogin({ phone: m.phone, fullName: m.full_name, role: "member" });
      check(await supabase.from("members").update({ profile_id: login.userId }).eq("id", m.id));
      password = login.password;
    }
    const { data: settings } = await supabase.from("gym_settings").select("gym_name, app_url").single();
    const h = await headers();
    const url = settings?.app_url || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
    const message = fill(t.members.loginMessage, { gym: settings?.gym_name ?? t.app.name, phone: displayPhone(m.phone), password, url });
    done();
    return { ok: true, secret: { text: fill(t.members.tempPassword, { password }), link: whatsappLink(m.phone, message) } };
  });
}

export type ImportState = ActionState & { report?: string[] };

export async function importMembers(_: ImportState, form: FormData): Promise<ImportState> {
  await requireRole("admin");
  let report: string[] = [];
  const result = await run(async (t) => {
    const file = form.get("file");
    if (!(file instanceof File) || !file.size) throw new UserError("invalid");
    const [header = [], ...rows] = parseCsv(await file.text());
    if (!rows.length) return { ok: false, error: t.importer.empty };
    if (rows.length > 1000) return { ok: false, error: t.importer.tooMany };

    const supabase = await db();
    const plans = check(await supabase.from("membership_plans").select("id, name"));
    const planIds = new Map(plans.map((p) => [p.name.trim().toLowerCase(), p.id]));
    const columns = header.map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
    let added = 0;

    for (const [index, row] of rows.entries()) {
      const get = (key: string) => (row[columns.indexOf(key)] ?? "").trim();
      const skip = (problem: string) => report.push(fill(t.importer.row, { row: index + 2, problem }));

      const fullName = get("name");
      if (fullName.length < 2) { skip(t.importer.badName); continue; }
      const mobile = normalizePhone(get("phone"));
      if (!mobile) { skip(t.importer.badPhone); continue; }

      const data: Record<string, unknown> = { name: fullName.slice(0, 120), phone: mobile };
      let problem = "";
      for (const key of ["dob", "joined", "start_date", "end_date"]) {
        if (!get(key)) continue;
        const iso = parseDate(get(key));
        if (!iso) problem = t.importer.badDate;
        data[key] = iso;
      }
      for (const key of ["paid", "due"]) {
        if (!get(key)) continue;
        const value = Number(get(key).replace(/[₹,\s]/g, ""));
        if (!Number.isFinite(value) || value < 0 || value > 10_000_000) problem = t.importer.badMoney;
        data[key] = value;
      }
      if (get("plan")) {
        const id = planIds.get(get("plan").toLowerCase());
        if (!id) problem = t.importer.badPlan;
        data.plan_id = id;
      }
      if (problem) { skip(problem); continue; }

      const gender = get("gender").toLowerCase();
      if (["male", "female", "other"].includes(gender)) data.gender = gender;
      if (get("address")) data.address = get("address").slice(0, 500);
      data.consent = ["yes", "y", "true", "1", "haan", "हाँ"].includes(get("consent").toLowerCase());

      const { error } = await supabase.rpc("import_member", { p: data });
      if (!error) added++;
      else skip(error.code === "23505" ? t.importer.duplicate : /overlap/.test(error.message) ? t.importer.overlap : t.importer.failed);
    }
    done();
    return { ok: true, message: fill(t.importer.result, { added, skipped: report.length }) };
  });
  return { ...result, report: report.slice(0, 100) };
}
