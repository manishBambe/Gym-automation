import { getSession } from "@/lib/auth";
import { toCsv } from "@/lib/csv";
import { todayIST } from "@/lib/format";
import { db } from "@/lib/supabase/server";

type Row = (string | number | null | undefined)[];

export async function GET(_: Request, { params }: { params: Promise<{ kind: string }> }) {
  const session = await getSession();
  if (session?.role !== "admin") return new Response("Forbidden", { status: 403 });
  const { kind } = await params;
  if (kind !== "members" && kind !== "payments") return new Response("Not found", { status: 404 });

  const supabase = await db();
  const rows: Row[] = [kind === "members"
    ? ["member_id", "name", "phone", "gender", "dob", "joined", "valid_till", "last_visit", "consent", "archived"]
    : ["receipt", "date", "member_id", "name", "amount", "method", "reference", "voided", "void_reason"]];

  // The API returns at most 1000 rows per request.
  for (let from = 0; ; from += 1000) {
    if (kind === "members") {
      const { data, error } = await supabase.from("members").select("*").order("member_code").range(from, from + 999);
      if (error) return new Response("Export failed", { status: 500 });
      for (const m of data) rows.push([m.member_code, m.full_name, m.phone, m.gender, m.dob, m.joined_on, m.membership_end, m.last_visit_on, m.whatsapp_opt_in ? "yes" : "no", m.archived_at ? "yes" : "no"]);
      if (data.length < 1000) break;
    } else {
      const { data, error } = await supabase.from("payments").select("*, members(member_code, full_name)").order("receipt_no").range(from, from + 999);
      if (error) return new Response("Export failed", { status: 500 });
      for (const p of data) rows.push([p.receipt_no, p.paid_on, p.members?.member_code, p.members?.full_name, Number(p.amount), p.method, p.reference, p.voided_at ? "yes" : "no", p.void_reason]);
      if (data.length < 1000) break;
    }
  }

  return new Response(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${kind}-${todayIST()}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
