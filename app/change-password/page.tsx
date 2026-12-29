import { redirect } from "next/navigation";
import { changePassword, signOut } from "@/app/actions/auth";
import { Brand } from "@/components/brand";
import { ActionForm, SubmitButton } from "@/components/form";
import { Field } from "@/components/ui";
import { getSession } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function ChangePassword() {
  if (!(await getSession())) redirect("/login");
  const { t } = await getT();
  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <div className="card w-full max-w-sm">
        <Brand name={t.app.name} />
        <h1 className="mt-5 text-2xl font-bold uppercase">{t.auth.newPasswordTitle}</h1>
        <p className="mb-4 text-sm text-muted">{t.auth.newPasswordHelp}</p>
        <ActionForm action={changePassword} className="space-y-3">
          <Field label={t.auth.newPassword}>
            <input className="input" type="password" name="password" minLength={8} autoComplete="new-password" required />
          </Field>
          <Field label={t.auth.repeatPassword}>
            <input className="input" type="password" name="repeat" minLength={8} autoComplete="new-password" required />
          </Field>
          <SubmitButton className="btn btn-primary w-full">{t.common.save}</SubmitButton>
        </ActionForm>
        <form action={signOut} className="mt-3 text-center">
          <button className="text-sm text-muted underline">{t.nav.signOut}</button>
        </form>
      </div>
    </main>
  );
}
