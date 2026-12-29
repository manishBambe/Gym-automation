import Link from "next/link";
import { Check, ListTodo, MessageCircle, Phone, X } from "lucide-react";
import { setTaskStatus } from "@/app/actions/gym";
import { date, todayIST } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { whatsappLink } from "@/lib/links";
import { ActionForm, SubmitButton } from "./form";
import { Badge, EmptyState } from "./ui";

export type TaskRow = {
  id: string; type: string; title: string; due_on: string; status: string;
  member_id: string | null; lead_id: string | null;
  members: { phone: string } | null; leads: { phone: string } | null;
};

export async function TaskList({ tasks, emptyText }: { tasks: TaskRow[]; emptyText: string }) {
  const { t, locale } = await getT();
  const today = todayIST();
  if (!tasks.length) return <EmptyState icon={ListTodo} title={emptyText} />;
  return (
    <ul className="divide-y divide-line">
      {tasks.map((task) => {
        const phone = task.members?.phone ?? task.leads?.phone;
        const href = task.member_id ? `/members/${task.member_id}` : task.lead_id ? `/leads/${task.lead_id}` : null;
        return (
          <li key={task.id} className="flex flex-wrap items-center gap-2 py-2.5">
            <div className="min-w-44 flex-1">
              {href ? <Link href={href} className="text-sm font-semibold hover:text-accent-ink">{task.title}</Link>
                    : <p className="text-sm font-semibold">{task.title}</p>}
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted">
                <Badge>{t.tasks.types[task.type as "general"]}</Badge>
                {date(task.due_on, locale)}
                {task.status === "open" && task.due_on < today && <Badge tone="bad">{t.tasks.overdue}</Badge>}
              </p>
            </div>
            {phone && (
              <>
                <a className="btn btn-sm" href={`tel:+${phone}`} aria-label={t.common.call}><Phone className="size-4" /></a>
                <a className="btn btn-sm" href={whatsappLink(phone)} target="_blank" rel="noreferrer" aria-label={t.common.whatsapp}>
                  <MessageCircle className="size-4" />
                </a>
              </>
            )}
            {task.status === "open" && (
              <ActionForm action={setTaskStatus.bind(null, task.id)} className="flex gap-1">
                <SubmitButton className="btn btn-sm" name="status" value="done"><Check className="size-4" />{t.tasks.markDone}</SubmitButton>
                <SubmitButton className="btn btn-sm" name="status" value="cancelled">
                  <X className="size-4" aria-hidden /><span className="sr-only">{t.tasks.dismiss}</span>
                </SubmitButton>
              </ActionForm>
            )}
          </li>
        );
      })}
    </ul>
  );
}
