import { Plus } from "lucide-react";
import { savePlan } from "@/app/actions/gym";
import { ActionForm, Modal, SubmitButton } from "@/components/form";
import { Badge, Field, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { money } from "@/lib/format";
import { fill, type Dictionary } from "@/lib/i18n";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

type Plan = { id: string; name: string; duration_months: number; price: number; description: string | null; active: boolean };

function PlanForm({ t, plan }: { t: Dictionary; plan?: Plan }) {
  return (
    <ActionForm action={savePlan.bind(null, plan?.id ?? null)} keepValues={Boolean(plan)} className="grid gap-3 sm:grid-cols-2">
      <Field label={t.common.name}><input className="input" name="name" defaultValue={plan?.name} required /></Field>
      <Field label={t.plans.price}><input className="input" type="number" name="price" min={0} step="0.01" defaultValue={plan?.price || ""} required inputMode="decimal" /></Field>
      <Field label={t.plans.duration}>
        <select className="input" name="duration_months" defaultValue={plan?.duration_months ?? 1}>
          {[1, 3, 6, 12].map((n) => <option key={n} value={n}>{n === 1 ? t.plans.month : fill(t.plans.months, { n })}</option>)}
        </select>
      </Field>
      <Field label={t.common.notes}><input className="input" name="description" defaultValue={plan?.description ?? ""} /></Field>
      {plan && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="active" className="size-5 accent-[var(--accent)]" defaultChecked={plan.active} />{t.plans.sellable}
        </label>
      )}
      <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
    </ActionForm>
  );
}

export default async function Plans() {
  await requireRole("admin");
  const { t, locale } = await getT();
  const { data } = await (await db()).from("membership_plans").select("*").order("duration_months").order("name");

  return (
    <>
      <PageHeader title={t.plans.title}>
        <Modal label={t.plans.add} title={t.plans.add} className="btn btn-primary" icon={<Plus className="size-4" />}><PlanForm t={t} /></Modal>
      </PageHeader>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {(data as Plan[] | null)?.map((p) => (
          <li key={p.id} className={`card flex flex-col ${p.active ? "" : "opacity-60"}`}>
            <p className="font-display text-xl font-bold uppercase">{p.name}</p>
            <p className="text-xs text-muted">{p.duration_months === 1 ? t.plans.month : fill(t.plans.months, { n: p.duration_months })}</p>
            <p className="font-display my-3 text-4xl font-bold">{money(p.price, locale)}</p>
            {p.price <= 0 && <Badge tone="warn">{t.plans.priceNeeded}</Badge>}
            {p.description && <p className="text-sm text-muted">{p.description}</p>}
            <div className="mt-auto pt-3"><Modal label={t.common.edit} title={p.name} className="btn btn-sm"><PlanForm t={t} plan={p} /></Modal></div>
          </li>
        ))}
      </ul>
    </>
  );
}
