import { Bell } from "lucide-react";
import { markNotificationsRead } from "@/app/actions/gym";
import { ActionForm, SubmitButton } from "@/components/form";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export default async function Notifications() {
  const session = await requireRole("member");
  const { t, locale } = await getT();
  const { data } = await (await db()).from("notifications").select("*").eq("profile_id", session.userId)
    .order("created_at", { ascending: false }).limit(50);
  const unread = data?.some((n) => !n.read_at);
  return (
    <>
      <PageHeader title={t.nav.notifications}>
        {unread && <ActionForm action={markNotificationsRead}><SubmitButton className="btn btn-sm">{t.common.done}</SubmitButton></ActionForm>}
      </PageHeader>
      {!data?.length ? <div className="card"><EmptyState icon={Bell} title={t.me.notificationsEmpty} /></div> : (
        <ul className="space-y-2">
          {data.map((n) => (
            <li key={n.id} className={`card !p-4 ${n.read_at ? "" : "!border-accent"}`}>
              <p className="font-semibold">{locale === "hi" ? n.title_hi : n.title_en}</p>
              <p className="text-sm">{locale === "hi" ? n.body_hi : n.body_en}</p>
              <p className="mt-1 text-xs text-muted">{dateTime(n.created_at, locale)}</p>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
