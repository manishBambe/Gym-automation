import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { checkOut } from "@/app/actions/gym";
import { ActionForm, SubmitButton } from "@/components/form";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { date, time, todayIST } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export default async function Attendance({ searchParams }: { searchParams: Promise<{ day?: string }> }) {
  await requireRole("admin", "trainer");
  const { t, locale } = await getT();
  const wanted = (await searchParams).day ?? "";
  const today = todayIST();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(wanted) ? wanted : today;
  const { data } = await (await db()).from("attendance")
    .select("id, member_id, check_in_at, check_out_at, source, auto_closed, members(full_name, member_code)")
    .eq("day", day).order("check_in_at", { ascending: false }).limit(1000);
  const inside = data?.filter((a) => !a.check_out_at).length ?? 0;

  return (
    <>
      <PageHeader title={t.attendance.title} subtitle={date(day, locale, { weekday: "long" })}>
        <Link href="/checkin" className="btn btn-primary">{t.nav.checkin}</Link>
      </PageHeader>
      <form className="mb-4 flex flex-wrap items-center gap-2">
        <input className="input !w-auto" type="date" name="day" defaultValue={day} max={today} aria-label={t.attendance.day} />
        <button className="btn">{t.common.view}</button>
        <Badge tone="accent">{t.attendance.total}: {data?.length ?? 0}</Badge>
        {day === today && <Badge tone="good">{t.attendance.stillIn}: {inside}</Badge>}
      </form>
      {!data?.length ? <div className="card"><EmptyState icon={CalendarCheck} title={t.attendance.empty} /></div> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>{t.common.name}</th><th>{t.attendance.in}</th><th>{t.attendance.out}</th><th>{t.attendance.source}</th></tr></thead>
            <tbody>
              {data.map((a) => {
                const m = a.members as unknown as { full_name: string; member_code: string } | null;
                return (
                  <tr key={a.id}>
                    <td>
                      <Link href={`/members/${a.member_id}`} className="font-semibold">{m?.full_name}</Link>
                      <span className="block text-xs text-muted">{m?.member_code}</span>
                    </td>
                    <td>{time(a.check_in_at, locale)}</td>
                    <td>
                      {a.check_out_at ? <>{time(a.check_out_at, locale)} {a.auto_closed && <Badge>{t.attendance.autoClosed}</Badge>}</> : (
                        <ActionForm action={checkOut.bind(null, a.id)}><SubmitButton className="btn btn-sm">{t.attendance.checkOut}</SubmitButton></ActionForm>
                      )}
                    </td>
                    <td>{a.source === "qr" ? t.attendance.qr : t.attendance.manual}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
