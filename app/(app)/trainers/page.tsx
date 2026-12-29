import { Dumbbell, Plus } from "lucide-react";
import { addTrainer, setTrainerActive, trainerPassword } from "@/app/actions/admin";
import { ActionForm, Modal, SubmitButton } from "@/components/form";
import { Avatar, Badge, EmptyState, Field, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

export default async function Trainers() {
  await requireRole("admin");
  const { t } = await getT();
  const supabase = await db();
  const [{ data: trainers }, { data: members }] = await Promise.all([
    supabase.from("trainers").select("*").order("full_name"),
    supabase.from("members").select("trainer_id").is("archived_at", null).not("trainer_id", "is", null),
  ]);

  return (
    <>
      <PageHeader title={t.trainers.title}>
        <Modal label={t.trainers.add} title={t.trainers.add} className="btn btn-primary" icon={<Plus className="size-4" />}>
          <p className="mb-3 text-sm text-muted">{t.trainers.loginHelp}</p>
          <ActionForm action={addTrainer} className="grid gap-3 sm:grid-cols-2">
            <Field label={t.common.name}><input className="input" name="full_name" required minLength={2} /></Field>
            <Field label={t.common.phone}><input className="input" name="phone" type="tel" inputMode="tel" required /></Field>
            <Field label={t.trainers.specialization} className="sm:col-span-2"><input className="input" name="specialization" /></Field>
            <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
          </ActionForm>
        </Modal>
      </PageHeader>
      {!trainers?.length ? <div className="card"><EmptyState icon={Dumbbell} title={t.trainers.empty} /></div> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {trainers.map((x) => (
            <li key={x.id} className="card">
              <div className="flex items-center gap-3">
                <Avatar name={x.full_name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{x.full_name}</p>
                  <p className="text-xs text-muted">{[displayPhone(x.phone), x.specialization].filter(Boolean).join(" · ")}</p>
                </div>
                <Badge tone={x.active ? "good" : "neutral"}>{x.active ? t.common.active : t.common.inactive}</Badge>
              </div>
              <p className="mt-3 text-sm">{t.trainers.members}: <b>{members?.filter((m) => m.trainer_id === x.id).length ?? 0}</b></p>
              <div className="mt-3 flex flex-wrap items-start gap-2">
                {x.profile_id && (
                  <ActionForm action={trainerPassword.bind(null, x.profile_id)}>
                    <SubmitButton className="btn btn-sm">{t.members.resetPassword}</SubmitButton>
                  </ActionForm>
                )}
                <ActionForm action={setTrainerActive.bind(null, x.id, !x.active)}>
                  <SubmitButton className="btn btn-sm">{x.active ? t.automations.turnOff : t.automations.turnOn}</SubmitButton>
                </ActionForm>
              </div>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
