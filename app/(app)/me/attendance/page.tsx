import { CalendarCheck } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, time } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export default async function MyAttendance() {
  const session = await requireRole("member");
  const { t, locale } = await getT();
  const { data } = session.memberId
    ? await (await db()).from("attendance").select("id, day, check_in_at, check_out_at").eq("member_id", session.memberId)
        .order("day", { ascending: false }).limit(120)
    : { data: [] };
  return (
    <>
      <PageHeader title={t.attendance.title} />
      {!data?.length ? <div className="card"><EmptyState icon={CalendarCheck} title={t.members.never} /></div> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t.attendance.day}</th><th>{t.attendance.in}</th><th>{t.attendance.out}</th></tr></thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}><td>{date(a.day, locale, { weekday: "short" })}</td><td>{time(a.check_in_at, locale)}</td><td>{time(a.check_out_at, locale)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
