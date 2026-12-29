import type { Metadata } from "next";
import QRCode from "qrcode";
import { Brand } from "@/components/brand";
import { Toggles } from "@/components/toggles";
import { money } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { upiLink } from "@/lib/links";
import { db } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Payment" };

type PayInfo = {
  gym_name: string; upi_id: string | null; payee: string; first_name: string; member_code: string;
  plan: string; total: number; due: number;
};

export default async function Pay({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const { t, locale } = await getT();
  const valid = /^[0-9a-f-]{36}$/i.test(token);
  const info = valid ? ((await (await db()).rpc("pay_info", { p_token: token })).data as PayInfo | null) : null;
  const link = info && info.upi_id && info.due > 0
    ? upiLink({ upiId: info.upi_id, payee: info.payee, amount: Number(info.due), note: `${info.member_code} ${info.plan}` })
    : null;
  const qr = link ? await QRCode.toString(link, { type: "svg", margin: 1 }) : null;

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col p-5">
      <div className="mb-5 flex items-center justify-between gap-2">
        <Brand name={info?.gym_name ?? t.app.name} />
        <div className="flex gap-2"><Toggles /></div>
      </div>
      <div className="card text-center">
        {!info ? (
          <p className="py-6">{t.pay.notFound}</p>
        ) : (
          <>
            <h1 className="text-2xl font-bold uppercase">{t.pay.title}</h1>
            <p className="text-sm text-muted">{info.first_name} · {info.member_code} · {info.plan}</p>
            {info.due <= 0 ? (
              <p className="tone-good mt-5 rounded-xl p-4 font-semibold">{t.pay.paid}</p>
            ) : (
              <>
                <p className="mt-4 text-xs font-semibold text-muted">{t.pay.due}</p>
                <p className="font-display text-5xl font-bold">{money(info.due, locale)}</p>
                {!link ? (
                  <p className="tone-warn mt-4 rounded-xl p-3 text-sm">{t.pay.noUpi}</p>
                ) : (
                  <>
                    <a href={link} className="btn btn-primary mt-4 w-full">{t.pay.openUpi}</a>
                    <p className="mt-4 text-sm text-muted">{t.pay.scan}</p>
                    <div className="mx-auto mt-2 w-52 overflow-hidden rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: qr! }} />
                    <p className="mt-2 text-sm font-semibold">{info.upi_id}</p>
                    <p className="mt-4 text-xs text-muted">{t.pay.after}</p>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </main>
  );
}
