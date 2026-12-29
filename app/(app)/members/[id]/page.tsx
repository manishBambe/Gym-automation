import Link from "next/link";
import { notFound } from "next/navigation";
import { MessageCircle, Pencil, Phone, Plus } from "lucide-react";
import { addProgress } from "@/app/actions/gym";
import {
  addMembership, addNote, cancelMembership, endFreeze, freezeMembership, memberLogin, recordPayment, setArchived,
} from "@/app/actions/members";
import { ActionForm, Modal, SubmitButton } from "@/components/form";
import { MemberForm, type MemberRecord } from "@/components/member-form";
import { MethodFields } from "@/components/pay-fields";
import { Avatar, Badge, Field, PageHeader, Section } from "@/components/ui";
import { WorkoutList, type Workout } from "@/components/workouts";
import { requireRole } from "@/lib/auth";
import { date, money, time, todayIST } from "@/lib/format";
import { fill } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { whatsappLink } from "@/lib/links";
import { statusBadge } from "@/lib/member-status";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

export default async function MemberPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }>;
}) {
  const session = await requireRole("admin", "trainer");
  const isAdmin = session.role === "admin";
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const { t, locale } = await getT();
  const supabase = await db();
  const { data: m } = await supabase.from("members").select("*").eq("id", id).maybeSingle();
  if (!m) notFound();

  const tabs = isAdmin
    ? (["membership", "attendance", "workouts", "progress", "history", "profile"] as const)
    : (["attendance", "workouts", "progress", "profile"] as const);
  const wanted = (await searchParams).tab;
  const tab = tabs.find((x) => x === wanted) ?? tabs[0];
  const tabLabel = {
    membership: t.members.membership, attendance: t.members.attendance, workouts: t.members.workouts,
    progress: t.members.progress, history: t.members.history, profile: t.members.profile,
  };
  const badge = statusBadge(m, t);
  const today = todayIST();

  return (
    <>
      <PageHeader title={m.full_name} subtitle={`${m.member_code} · ${displayPhone(m.phone)}`}>
        <Badge tone={badge.tone}>{badge.label}</Badge>
        <a className="btn" href={`tel:+${m.phone}`}><Phone className="size-4" />{t.common.call}</a>
        <a className="btn" href={whatsappLink(m.phone)} target="_blank" rel="noreferrer"><MessageCircle className="size-4" />{t.common.whatsapp}</a>
        {isAdmin && (
          <Modal label={t.common.edit} title={t.members.editTitle} icon={<Pencil className="size-4" />}>
            <MemberForm member={m as MemberRecord} />
          </Modal>
        )}
      </PageHeader>

      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        {tabs.map((x) => (
          <Link key={x} href={{ query: { tab: x } }} className={`chip ${tab === x ? "chip-on" : ""}`}>{tabLabel[x]}</Link>
        ))}
      </div>

      {tab === "membership" && <Membership memberId={m.id} phone={m.phone} name={m.full_name} />}

      {tab === "attendance" && <Attendance memberId={m.id} />}

      {tab === "workouts" && (
        <WorkoutList
          editableFor={m.id}
          plans={((await supabase.from("workout_plans").select("id, title, goal, active, days").eq("member_id", m.id)
            .order("active", { ascending: false }).order("created_at", { ascending: false })).data ?? []) as Workout[]}
        />
      )}

      {tab === "progress" && <Progress memberId={m.id} />}

      {tab === "history" && <History memberId={m.id} />}

      {tab === "profile" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Section title={t.members.profile}>
            <dl className="grid grid-cols-2 gap-3 text-sm">
              {([
                [t.members.joined, date(m.joined_on, locale)],
                [t.members.dob, date(m.dob, locale)],
                [t.members.gender, m.gender ? t.members[m.gender as "male"] : "—"],
                [t.common.email, m.email ?? "—"],
                [t.members.emergency, m.emergency_contact ?? "—"],
                [t.members.address, m.address ?? "—"],
                [t.members.lastVisit, m.last_visit_on ? date(m.last_visit_on, locale) : t.members.never],
                [t.common.whatsapp, m.whatsapp_opt_in ? t.members.consentOn : t.members.noConsent],
              ] as const).map(([k, v]) => (
                <div key={k} className="min-w-0"><dt className="label">{k}</dt><dd className="break-words">{v}</dd></div>
              ))}
            </dl>
          </Section>
          {isAdmin && (
            <Section title={t.members.login}>
              <p className="mb-3 text-sm text-muted">{m.profile_id ? t.members.hasLogin : t.members.loginHelp}</p>
              <ActionForm action={memberLogin.bind(null, m.id)}>
                <SubmitButton className="btn">{m.profile_id ? t.members.resetPassword : t.members.createLogin}</SubmitButton>
              </ActionForm>
              <hr className="my-4 border-line" />
              <p className="mb-3 text-sm text-muted">{t.members.archiveHelp}</p>
              <ActionForm action={setArchived.bind(null, m.id, !m.archived_at)}>
                <SubmitButton className="btn btn-danger">{m.archived_at ? t.members.restore : t.members.archive}</SubmitButton>
              </ActionForm>
            </Section>
          )}
        </div>
      )}
    </>
  );

  async function Membership({ memberId, phone, name }: { memberId: string; phone: string; name: string }) {
    const [plans, memberships, freezes, payments, settings] = await Promise.all([
      supabase.from("membership_plans").select("id, name, price, duration_months").eq("active", true).gt("price", 0).order("duration_months"),
      supabase.from("membership_balances").select("*").eq("member_id", memberId).order("start_date", { ascending: false }),
      supabase.from("membership_freezes").select("id, membership_id, start_date, end_date, days").eq("member_id", memberId).order("start_date"),
      supabase.from("payments").select("id, receipt_no, amount, method, paid_on, voided_at").eq("member_id", memberId).order("created_at", { ascending: false }),
      supabase.from("gym_settings").select("gym_name, app_url").single(),
    ]);
    const due = (memberships.data ?? []).reduce((sum, x) => sum + Number(x.due), 0);

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <Modal label={t.members.sell} title={t.members.sell} className="btn btn-primary" icon={<Plus className="size-4" />}>
            {!plans.data?.length ? (
              <p className="text-sm">{t.errors.plan_price_not_set} <Link className="underline" href="/plans">{t.nav.plans}</Link></p>
            ) : (
              <ActionForm action={addMembership.bind(null, memberId)} className="grid gap-3 sm:grid-cols-2">
                <Field label={t.members.plan} className="sm:col-span-2">
                  <select className="input" name="plan_id" required>
                    {plans.data.map((p) => <option key={p.id} value={p.id}>{p.name} — {money(p.price, locale)}</option>)}
                  </select>
                </Field>
                <Field label={t.members.startDate} className="sm:col-span-2">
                  <input className="input" type="date" name="start_date" />
                  <span className="mt-1 block text-xs text-muted">{t.members.startHelp}</span>
                </Field>
                <Field label={t.members.discount}><input className="input" type="number" name="discount" min={0} step="0.01" inputMode="decimal" /></Field>
                <Field label={t.members.paidNow}><input className="input" type="number" name="paid" min={0} step="0.01" inputMode="decimal" /></Field>
                <MethodFields t={t} />
                <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
              </ActionForm>
            )}
          </Modal>
          {due > 0 && <Badge tone="bad">{t.members.due}: {money(due, locale)}</Badge>}
        </div>

        {!memberships.data?.length && <div className="card text-sm text-muted">{t.members.noMemberships}</div>}

        {memberships.data?.map((ms) => {
          const cancelled = Boolean(ms.cancelled_at);
          const live = !cancelled && ms.end_date >= today;
          const mine = (freezes.data ?? []).filter((f) => f.membership_id === ms.id);
          const link = settings.data?.app_url ? `${settings.data.app_url}/pay/${ms.pay_token}` : "";
          return (
            <article key={ms.id} className={`card ${cancelled ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xl font-semibold uppercase">{ms.plan_name}</h3>
                  <p className="text-sm text-muted">{date(ms.start_date, locale)} – {date(ms.end_date, locale)}</p>
                </div>
                {cancelled ? <Badge>{t.members.cancelled}</Badge>
                  : ms.due > 0 ? <Badge tone="warn">{t.members.due}: {money(ms.due, locale)}</Badge>
                  : <Badge tone="good">{t.members.paid}</Badge>}
              </div>
              <p className="mt-2 text-sm">
                {t.members.total}: <b>{money(ms.total, locale)}</b> · {t.members.paid}: <b>{money(ms.paid, locale)}</b>
              </p>
              {mine.map((f) => (
                <div key={f.id} className="tone-accent mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm">
                  <span>{t.members.statusFrozen}: {date(f.start_date, locale)} – {date(f.end_date, locale)} ({f.days} {t.common.days})</span>
                  {f.end_date >= today && (
                    <ActionForm action={endFreeze.bind(null, f.id)}><SubmitButton className="btn btn-sm">{t.members.endFreeze}</SubmitButton></ActionForm>
                  )}
                </div>
              ))}
              {!cancelled && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {ms.due > 0 && (
                    <Modal label={t.members.collect} title={t.members.collect} className="btn btn-primary btn-sm">
                      <ActionForm action={recordPayment.bind(null, ms.id)} className="grid gap-3 sm:grid-cols-2">
                        <Field label={t.common.amount}>
                          <input className="input" type="number" name="amount" min={1} max={ms.due} step="0.01" defaultValue={ms.due} required inputMode="decimal" />
                        </Field>
                        <Field label={t.common.date}><input className="input" type="date" name="paid_on" max={today} defaultValue={today} /></Field>
                        <MethodFields t={t} />
                        <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
                      </ActionForm>
                    </Modal>
                  )}
                  {ms.due > 0 && (
                    <a className="btn btn-sm" target="_blank" rel="noreferrer"
                       href={whatsappLink(phone, fill(t.payments.reminderText, { name, amount: String(ms.due), gym: settings.data?.gym_name ?? "", link }))}>
                      {t.payments.remind}
                    </a>
                  )}
                  {ms.due > 0 && <Link className="btn btn-sm" href={`/pay/${ms.pay_token}`} target="_blank">{t.members.payLink}</Link>}
                  {live && (
                    <Modal label={t.members.freeze} title={t.members.freeze} className="btn btn-sm">
                      <ActionForm action={freezeMembership.bind(null, ms.id)} className="grid gap-3 sm:grid-cols-2">
                        <Field label={t.members.freezeFrom}><input className="input" type="date" name="start" min={today} defaultValue={today} /></Field>
                        <Field label={t.members.freezeDays}><input className="input" type="number" name="days" min={1} required /></Field>
                        <Field label={t.common.reason} className="sm:col-span-2"><input className="input" name="reason" /></Field>
                        <div className="sm:col-span-2"><SubmitButton>{t.members.freeze}</SubmitButton></div>
                      </ActionForm>
                    </Modal>
                  )}
                  <Modal label={t.members.cancelPlan} title={t.members.cancelPlan} className="btn btn-danger btn-sm">
                    <ActionForm action={cancelMembership.bind(null, ms.id)} className="space-y-3">
                      <Field label={t.common.reason}><input className="input" name="reason" required minLength={3} /></Field>
                      <SubmitButton className="btn btn-danger">{t.common.confirm}</SubmitButton>
                    </ActionForm>
                  </Modal>
                </div>
              )}
            </article>
          );
        })}

        {!!payments.data?.length && (
          <Section title={t.members.payments}>
            <ul className="divide-y divide-line text-sm">
              {payments.data.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-2 py-2">
                  <Link href={`/receipt/${p.id}`} className="font-semibold text-accent-ink underline">{p.receipt_no}</Link>
                  <span className="text-muted">{date(p.paid_on, locale)} · {t.payments[p.method as "cash"]}</span>
                  <span className={`font-semibold tabular-nums ${p.voided_at ? "text-muted line-through" : ""}`}>{money(p.amount, locale)}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    );
  }

  async function Attendance({ memberId }: { memberId: string }) {
    const { data } = await supabase.from("attendance").select("id, day, check_in_at, check_out_at, source")
      .eq("member_id", memberId).order("day", { ascending: false }).limit(60);
    if (!data?.length) return <div className="card text-sm text-muted">{t.members.lastVisit}: {t.members.never}</div>;
    return (
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>{t.attendance.day}</th><th>{t.attendance.in}</th><th>{t.attendance.out}</th><th>{t.attendance.source}</th></tr></thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id}>
                <td>{date(a.day, locale)}</td><td>{time(a.check_in_at, locale)}</td><td>{time(a.check_out_at, locale)}</td>
                <td>{a.source === "qr" ? t.attendance.qr : t.attendance.manual}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  async function Progress({ memberId }: { memberId: string }) {
    const { data } = await supabase.from("progress_entries").select("*").eq("member_id", memberId)
      .order("recorded_on", { ascending: false }).order("created_at", { ascending: false }).limit(60);
    const cols = [
      ["weight_kg", t.progress.weight], ["body_fat", t.progress.bodyFat], ["chest_cm", t.progress.chest],
      ["waist_cm", t.progress.waist], ["arm_cm", t.progress.arm], ["thigh_cm", t.progress.thigh],
    ] as const;
    return (
      <div className="space-y-3">
        <Modal label={t.progress.add} title={t.progress.add} className="btn btn-primary" icon={<Plus className="size-4" />}>
          <ActionForm action={addProgress.bind(null, memberId)} className="grid grid-cols-2 gap-3">
            {cols.map(([key, label]) => (
              <Field key={key} label={label}><input className="input" type="number" step="0.1" min={1} name={key} inputMode="decimal" /></Field>
            ))}
            <Field label={t.progress.note} className="col-span-2"><input className="input" name="note" /></Field>
            <div className="col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
          </ActionForm>
        </Modal>
        {!data?.length ? <div className="card text-sm text-muted">{t.progress.empty}</div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{t.common.date}</th>{cols.map(([k, l]) => <th key={k}>{l}</th>)}<th>{t.progress.note}</th></tr></thead>
              <tbody>
                {data.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{date(e.recorded_on, locale)}</td>
                    {cols.map(([k]) => <td key={k} className="tabular-nums">{e[k] ?? "—"}</td>)}
                    <td>{e.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  }

  async function History({ memberId }: { memberId: string }) {
    const { data } = await supabase.from("member_events").select("id, kind, details, at").eq("member_id", memberId)
      .order("at", { ascending: false }).limit(100);
    return (
      <Section title={t.members.history}>
        <ActionForm action={addNote.bind(null, memberId)} className="mb-3 flex gap-2">
          <input className="input" name="note" placeholder={t.members.addNote} aria-label={t.members.addNote} required />
          <SubmitButton>{t.common.add}</SubmitButton>
        </ActionForm>
        <ul className="divide-y divide-line text-sm">
          {data?.map((e) => {
            const d = e.details as { note?: string; plan?: string; reason?: string; days?: number; days_used?: number };
            const extra = d.note ?? [d.plan, d.reason, d.days && `${d.days} ${t.common.days}`].filter(Boolean).join(" · ");
            return (
              <li key={e.id} className="flex justify-between gap-3 py-2">
                <span><b>{t.members.events[e.kind as "note"] ?? e.kind}</b>{extra && <span className="text-muted"> — {extra}</span>}</span>
                <span className="shrink-0 text-muted">{date(e.at, locale)}</span>
              </li>
            );
          })}
        </ul>
      </Section>
    );
  }
}
