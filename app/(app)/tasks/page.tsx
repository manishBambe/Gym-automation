import Link from "next/link";
import { Plus } from "lucide-react";
import { addTask } from "@/app/actions/gym";
import { ActionForm, Modal, SubmitButton } from "@/components/form";
import { TaskList, type TaskRow } from "@/components/task-list";
import { Field, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { todayIST } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export default async function Tasks({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const session = await requireRole("admin", "trainer");
  const { t } = await getT();
  const finished = (await searchParams).view === "done";
  const supabase = await db();
  let query = supabase.from("tasks")
    .select("id, type, title, due_on, status, member_id, lead_id, members(phone), leads(phone)").limit(200);
  query = finished ? query.neq("status", "open").order("completed_at", { ascending: false }) : query.eq("status", "open").order("due_on");
  const [{ data }, people] = await Promise.all([
    query,
    session.role === "admin"
      ? supabase.from("profiles").select("id, full_name").in("role", ["admin", "trainer"]).eq("is_active", true)
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);

  return (
    <>
      <PageHeader title={t.tasks.title}>
        {session.role === "admin" && (
          <Modal label={t.tasks.add} title={t.tasks.add} className="btn btn-primary" icon={<Plus className="size-4" />}>
            <ActionForm action={addTask} className="grid gap-3 sm:grid-cols-2">
              <Field label={t.tasks.taskTitle} className="sm:col-span-2"><input className="input" name="title" required minLength={2} /></Field>
              <Field label={t.tasks.due}><input className="input" type="date" name="due_on" defaultValue={todayIST()} /></Field>
              <Field label={t.tasks.assignee}>
                <select className="input" name="assigned_to" defaultValue={session.userId}>
                  {people.data?.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                </select>
              </Field>
              <div className="sm:col-span-2"><SubmitButton>{t.common.save}</SubmitButton></div>
            </ActionForm>
          </Modal>
        )}
      </PageHeader>
      <div className="mb-4 flex gap-2">
        <Link href="/tasks" className={`chip ${!finished ? "chip-on" : ""}`}>{t.tasks.open}</Link>
        <Link href="/tasks?view=done" className={`chip ${finished ? "chip-on" : ""}`}>{t.common.done}</Link>
      </div>
      <div className="card"><TaskList tasks={(data ?? []) as unknown as TaskRow[]} emptyText={t.tasks.empty} /></div>
    </>
  );
}
