import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { messageAction } from "@/app/actions/admin";
import { ActionForm, SubmitButton } from "@/components/form";
import { Badge, EmptyState, PageHeader, Pager, type Tone } from "@/components/ui";
import { WhatsAppSend } from "@/components/whatsapp-send";
import { requireRole } from "@/lib/auth";
import { dateTime } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { displayPhone } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

const STATUSES = ["manual", "queued", "sent", "delivered", "read", "failed", "manual_sent", "skipped", "cancelled"] as const;
const TONE: Record<string, Tone> = {
  queued: "neutral", sending: "neutral", sent: "good", delivered: "good", read: "good", failed: "bad",
  manual: "warn", manual_sent: "good", skipped: "neutral", cancelled: "neutral",
};
const SIZE = 40;

export default async function Messages({ searchParams }: { searchParams: Promise<{ status?: string; page?: string }> }) {
  await requireRole("admin");
  const { t, locale } = await getT();
  const params = await searchParams;
  const status = STATUSES.find((s) => s === params.status);
  const page = Math.max(1, Number(params.page) || 1);
  let query = (await db()).from("message_logs").select("*").order("created_at", { ascending: false }).range((page - 1) * SIZE, page * SIZE);
  if (status) query = query.eq("status", status);
  const { data } = await query;

  return (
    <>
      <PageHeader title={t.messages.title} subtitle={status === "manual" ? t.messages.manualHelp : undefined} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1">
        <Link href="/messages" className={`chip ${!status ? "chip-on" : ""}`}>{t.common.all}</Link>
        {STATUSES.map((s) => <Link key={s} href={{ query: { status: s } }} className={`chip ${status === s ? "chip-on" : ""}`}>{t.messages.statuses[s]}</Link>)}
      </div>
      {!data?.length ? <div className="card"><EmptyState icon={MessageCircle} title={t.messages.empty} /></div> : (
        <ul className="space-y-2">
          {data.slice(0, SIZE).map((m) => {
            const reason = m.error ? (t.messages.reasons[m.error as keyof typeof t.messages.reasons] ?? m.error) : null;
            const canSend = m.to_phone && (m.status === "manual" || m.status === "failed");
            return (
              <li key={m.id} className="card !p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold">
                    {m.recipient_name} <span className="font-normal text-muted">{displayPhone(m.to_phone)} · {dateTime(m.created_at, locale)}</span>
                  </p>
                  <Badge tone={TONE[m.status]}>{t.messages.statuses[m.status as "sent"]}</Badge>
                </div>
                <p className="mt-1 text-sm">{m.body}</p>
                {reason && <p className="mt-1 text-xs text-bad">{t.messages.error}: {reason}</p>}
                {(canSend || m.status === "queued") && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {canSend && <WhatsAppSend phone={m.to_phone} text={m.body} />}
                    <ActionForm action={messageAction.bind(null, m.id)} className="flex flex-wrap gap-2">
                      {canSend && <SubmitButton className="btn btn-sm" name="action" value="manual_sent">{t.messages.markSent}</SubmitButton>}
                      {m.status === "failed" && <SubmitButton className="btn btn-sm" name="action" value="retry">{t.messages.retry}</SubmitButton>}
                      <SubmitButton className="btn btn-sm btn-danger" name="action" value="cancel">{t.messages.cancel}</SubmitButton>
                    </ActionForm>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pager page={page} hasMore={(data?.length ?? 0) > SIZE} params={{ status }} labels={t.common} />
    </>
  );
}
