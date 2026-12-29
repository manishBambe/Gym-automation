"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { run, UserError, type ActionState } from "@/lib/actions";
import { getSession, homeFor } from "@/lib/auth";
import { asLocale, LOCALE_COOKIE } from "@/lib/i18n";
import { loginEmail } from "@/lib/phone";
import { db } from "@/lib/supabase/server";

const YEAR = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" } as const;

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const email = loginEmail(String(form.get("identifier") ?? ""));
    const password = String(form.get("password") ?? "");
    if (!email || !password) throw new UserError("badLogin");
    const supabase = await db();
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw new UserError("badLogin");
    const { data: profile } = await supabase
      .from("profiles").select("role, is_active, locale, must_change_password").eq("id", data.user.id).maybeSingle();
    if (!profile?.is_active) {
      await supabase.auth.signOut();
      throw new UserError("inactiveAccount");
    }
    const store = await cookies();
    if (!store.get(LOCALE_COOKIE)) store.set(LOCALE_COOKIE, profile.locale, YEAR);
    redirect(profile.must_change_password ? "/change-password" : homeFor(profile.role));
  });
}

export async function signOut() {
  await (await db()).auth.signOut();
  redirect("/login");
}

export async function changePassword(_: ActionState, form: FormData): Promise<ActionState> {
  return run(async () => {
    const password = String(form.get("password") ?? "");
    if (password.length < 8 || !z.string().max(72).safeParse(password).success) throw new UserError("passwordShort");
    if (password !== form.get("repeat")) throw new UserError("passwordMatch");
    const supabase = await db();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) throw new UserError(error.code === "weak_password" ? "passwordShort" : "generic");
    await supabase.rpc("password_changed");
    const session = await getSession();
    redirect(session ? homeFor(session.role) : "/login");
  });
}

export async function toggleLocale() {
  const store = await cookies();
  const next = asLocale(store.get(LOCALE_COOKIE)?.value) === "en" ? "hi" : "en";
  store.set(LOCALE_COOKIE, next, YEAR);
  await (await db()).rpc("set_my_locale", { p_locale: next });
  revalidatePath("/", "layout");
}

export async function toggleTheme() {
  const store = await cookies();
  store.set("fw_theme", store.get("fw_theme")?.value === "dark" ? "light" : "dark", YEAR);
  revalidatePath("/", "layout");
}
