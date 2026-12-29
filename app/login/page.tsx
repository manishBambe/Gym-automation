import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { signIn, signOut } from "@/app/actions/auth";
import { Brand } from "@/components/brand";
import { ActionForm, SubmitButton } from "@/components/form";
import { InstagramLink } from "@/components/instagram-link";
import { Toggles } from "@/components/toggles";
import { Field } from "@/components/ui";
import { getSession, homeFor } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login() {
  const session = await getSession();
  if (session) redirect(homeFor(session.role));
  const { t } = await getT();
  const supabase = await db();
  const signedIn = Boolean((await supabase.auth.getClaims()).data?.claims);
  const gym = (await supabase.rpc("public_gym_info")).data as { instagram_url: string | null } | null;

  return (
    <main className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="hidden flex-col items-center justify-center gap-8 bg-black p-12 text-center text-white lg:flex">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icons/icon-512.png" alt="" width={320} height={320} className="size-80" />
        <p className="font-display -mt-10 text-6xl font-bold uppercase">
          <span className="text-[#d0121c]">Fitness</span> Warrior
        </p>
        <p className="font-display text-2xl font-semibold uppercase text-white/70">{t.app.tagline}</p>
        <InstagramLink url={gym?.instagram_url} className="text-white/70 hover:text-white" />
      </div>
      <div className="flex flex-col p-5">
        <div className="flex justify-end gap-2"><Toggles /></div>
        <div className="m-auto w-full max-w-sm py-8">
          <div className="mb-6 lg:hidden"><Brand name={t.app.name} /></div>
          <h1 className="mb-4 text-3xl font-bold uppercase">{t.auth.title}</h1>
          {signedIn && (
            <form action={signOut} className="tone-warn mb-4 rounded-xl px-3 py-2 text-sm font-medium">
              {t.errors.inactiveAccount} <button className="underline">{t.nav.signOut}</button>
            </form>
          )}
          <ActionForm action={signIn} keepValues className="space-y-3">
            <Field label={t.auth.identifier}>
              <input className="input" name="identifier" autoComplete="username" required />
            </Field>
            <Field label={t.auth.password}>
              <input className="input" name="password" type="password" autoComplete="current-password" required />
            </Field>
            <SubmitButton className="btn btn-primary w-full">{t.auth.submit}</SubmitButton>
          </ActionForm>
          <p className="mt-4 text-sm text-muted">{t.auth.help}</p>
          <InstagramLink url={gym?.instagram_url} className="mt-4 text-muted lg:hidden" />
        </div>
      </div>
    </main>
  );
}
