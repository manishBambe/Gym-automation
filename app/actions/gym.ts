"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase/server";
import { requireRole } from "@/lib/auth";
import { check, run, type ActionState } from "@/lib/actions";
import { amount, checkbox, fields, isoDate, name, phone, text, uuid } from "@/lib/forms";
import { z } from "zod";

const done = () => revalidatePath("/", "layout");

// ------------------------------------------------------------ check-in

export type CheckInResult = {
  ok: boolean; code: string; member_id?: string; name?: string; member_code?: string;
  end_date?: string | null; days_left?: number | null; due?: number | null;
};

export async function checkIn(input: { token?: string; memberId?: string }): Promise<CheckInResult> {
  await requireRole("admin", "trainer");
  const token = input.token?.trim();
  if (token !== undefined && !uuid.safeParse(token).success) return { ok: false, code: "not_found" };
  const { data, error } = await (await db()).rpc("check_in", {
    p_token: token ?? null,
    p_member: token ? null : uuid.parse(input.memberId),
  });
  if (error) {
    console.error(error);
    return { ok: false, code: "error" };
  }
  done();
  return data as CheckInResult;
}

export async function findMembers(query: string) {
  await requireRole("admin", "trainer");
  const q = query.replace(/[^\p{L}\p{M}\p{N} +-]/gu, "").trim().slice(0, 60);
  if (q.length < 2) return [];
  const { data } = await (await db()).from("members")
    .select("id, full_name, member_code, phone")
    .is("archived_at", null)
    .or(`full_name.ilike.%${q}%,member_code.ilike.%${q}%,phone.like.%${q.replace(/\D/g, "") || "x"}%`)
    .limit(8);
  return data ?? [];
}

export async function checkOut(attendanceId: string, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin", "trainer");
  return run(async () => {
    check(await (await db()).rpc("check_out", { p_attendance: uuid.parse(attendanceId) }));
    done();
  });
}

// ------------------------------------------------------------ training

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export async function saveWorkout(memberId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireRole("admin", "trainer");
  return run(async () => {
    const v = z.object({ title: name, goal: text.optional() }).parse(fields(form));
    const days = WEEK.map((day) => ({
      day,
      items: String(form.get(`day_${day}`) ?? "").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 30),
    })).filter((d) => d.items.length);
    if (!days.length) throw z.string().min(1).safeParse("").error;
    check(await (await db()).from("workout_plans").insert({
      member_id: uuid.parse(memberId), trainer_id: session.trainerId, title: v.title, goal: v.goal ?? null, days,
    }));
    done();
  });
}

export async function retireWorkout(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  const session = await requireRole("admin", "trainer");
  return run(async () => {
    const patch = session.trainerId ? { active: false, trainer_id: session.trainerId } : { active: false };
    check(await (await db()).from("workout_plans").update(patch).eq("id", uuid.parse(id)));
    done();
  });
}

export async function addProgress(memberId: string, _: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireRole("admin", "trainer");
  return run(async () => {
    const num = z.coerce.number().positive().max(1000).optional();
    const v = z.object({
      weight_kg: num, body_fat: num, chest_cm: num, waist_cm: num, arm_cm: num, thigh_cm: num, note: text.optional(),
    }).refine((x) => Object.values(x).some((y) => y !== undefined)).parse(fields(form));
    check(await (await db()).from("progress_entries").insert({ ...v, member_id: uuid.parse(memberId), recorded_by: session.userId }));
    done();
  });
}

// ------------------------------------------------------------ plans

export async function savePlan(id: string | null, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const v = z.object({
      name, price: amount, duration_months: z.coerce.number().refine((n) => [1, 3, 6, 12].includes(n)),
      description: text.optional(), active: checkbox,
    }).parse(fields(form));
    const supabase = await db();
    const row = { ...v, description: v.description ?? null };
    check(id ? await supabase.from("membership_plans").update(row).eq("id", uuid.parse(id))
             : await supabase.from("membership_plans").insert({ ...row, active: true }));
    done();
  });
}

// ------------------------------------------------------------ tasks

export async function addTask(_: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const v = z.object({ title: text.min(2), details: text.optional(), due_on: isoDate.optional(), assigned_to: uuid.optional() })
      .parse(fields(form));
    check(await (await db()).from("tasks").insert(v));
    done();
  });
}

export async function setTaskStatus(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin", "trainer");
  return run(async () => {
    const status = z.enum(["open", "done", "cancelled"]).parse(form.get("status"));
    check(await (await db()).from("tasks")
      .update({ status, completed_at: status === "open" ? null : new Date().toISOString() })
      .eq("id", uuid.parse(id)));
    done();
  });
}

// ------------------------------------------------------------ leads

const leadSchema = z.object({
  full_name: name, phone,
  source: z.enum(["walk_in", "call", "instagram", "referral", "website", "other"]).default("walk_in"),
  interest: text.optional(), trainer_id: uuid.optional(), language: z.enum(["en", "hi"]).default("en"),
  whatsapp_opt_in: checkbox, notes: text.optional(), referred_code: text.optional(),
});

export async function addLead(_: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async (t) => {
    const { referred_code, ...v } = leadSchema.parse(fields(form));
    const supabase = await db();
    let referred_by: string | null = null;
    if (referred_code) {
      const { data } = await supabase.from("members").select("id").ilike("member_code", referred_code.replace(/[%_\\]/g, "")).maybeSingle();
      if (!data) return { ok: false, error: t.errors.memberCode };
      referred_by = data.id;
    }
    check(await supabase.from("leads").insert({ ...v, referred_by }));
    done();
  });
}

export async function updateLead(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  const session = await requireRole("admin", "trainer");
  return run(async () => {
    const v = z.object({
      // "converted" is set only by convert_lead, so it cannot be picked by hand.
      status: z.enum(["new", "contacted", "interested", "trial", "lost", "converted"]),
      trial_date: isoDate.optional(), trial_attended: checkbox, next_followup_on: isoDate.optional(),
      lost_reason: text.optional(), notes: text.optional(), trainer_id: uuid.optional(),
    }).parse(fields(form));
    const supabase = await db();
    const current = check(await supabase.from("leads").select("member_id, status").eq("id", uuid.parse(id)).single());
    const patch: Record<string, unknown> = {
      status: current.member_id ? "converted" : v.status === "converted" ? current.status : v.status,
      trial_date: v.trial_date ?? null, trial_attended: v.trial_attended,
      next_followup_on: v.next_followup_on ?? null, lost_reason: v.lost_reason ?? null, notes: v.notes ?? null,
    };
    if (session.role === "admin") patch.trainer_id = v.trainer_id ?? null;
    check(await supabase.from("leads").update(patch).eq("id", id));
    done();
  });
}

export async function convertLead(id: string, _: ActionState, __: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    const memberId = check(await (await db()).rpc("convert_lead", { p_lead: uuid.parse(id) }));
    done();
    redirect(`/members/${memberId}`);
  });
}

export async function setReferralReward(id: string, _: ActionState, form: FormData): Promise<ActionState> {
  await requireRole("admin");
  return run(async () => {
    check(await (await db()).from("referrals").update({ reward_note: text.parse(String(form.get("reward_note") ?? "")) || null }).eq("id", uuid.parse(id)));
    done();
  });
}

export async function markNotificationsRead(_: ActionState, __: FormData): Promise<ActionState> {
  const session = await requireRole();
  return run(async () => {
    check(await (await db()).from("notifications").update({ read_at: new Date().toISOString() })
      .eq("profile_id", session.userId).is("read_at", null));
    done();
    return { ok: true };
  });
}
