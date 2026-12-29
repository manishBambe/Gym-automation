import { retireWorkout, saveWorkout } from "@/app/actions/gym";
import { getT } from "@/lib/i18n/server";
import { ActionForm, Modal, SubmitButton } from "./form";
import { Badge, EmptyState, Field } from "./ui";
import { Dumbbell, Plus } from "lucide-react";

export type Workout = { id: string; title: string; goal: string | null; active: boolean; days: { day: string; items: string[] }[] };

const WEEK = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export async function WorkoutList({ plans, editableFor }: { plans: Workout[]; editableFor?: string }) {
  const { t } = await getT();
  return (
    <div className="space-y-3">
      {editableFor && (
        <Modal label={t.workouts.add} title={t.workouts.add} className="btn btn-primary" icon={<Plus className="size-4" />}>
          <ActionForm action={saveWorkout.bind(null, editableFor)} className="grid gap-3 sm:grid-cols-2">
            <Field label={t.workouts.planTitle}><input className="input" name="title" required /></Field>
            <Field label={t.workouts.goal}><input className="input" name="goal" /></Field>
            {WEEK.map((d) => (
              <Field key={d} label={`${t.workouts.days[d]} — ${t.workouts.exercises}`}>
                <textarea className="input" name={`day_${d}`} rows={3} />
              </Field>
            ))}
            <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
          </ActionForm>
        </Modal>
      )}
      {!plans.length && <EmptyState icon={Dumbbell} title={t.workouts.empty} />}
      {plans.map((p) => (
        <article key={p.id} className="card">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-semibold uppercase">{p.title}</h3>
            <span className="flex items-center gap-2">
              <Badge tone={p.active ? "good" : "neutral"}>{p.active ? t.workouts.active : t.workouts.old}</Badge>
              {editableFor && p.active && (
                <ActionForm action={retireWorkout.bind(null, p.id)}>
                  <SubmitButton className="btn btn-sm">{t.workouts.retire}</SubmitButton>
                </ActionForm>
              )}
            </span>
          </div>
          {p.goal && <p className="text-sm text-muted">{p.goal}</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {p.days.map((d) => (
              <div key={d.day} className="rounded-xl bg-surface-2 p-3">
                <p className="text-xs font-bold uppercase text-accent-ink">{t.workouts.days[d.day as (typeof WEEK)[number]] ?? d.day}</p>
                <ul className="mt-1 text-sm">{d.items.map((x, i) => <li key={i}>{x}</li>)}</ul>
              </div>
            ))}
          </div>
        </article>
      ))}
    </div>
  );
}
