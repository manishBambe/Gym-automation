import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "./supabase/server";

export type Role = "admin" | "trainer" | "member";
export type Session = {
  userId: string;
  role: Role;
  name: string;
  mustChangePassword: boolean;
  memberId: string | null;
  trainerId: string | null;
};

export const getSession = cache(async (): Promise<Session | null> => {
  const supabase = await db();
  // Signature is verified locally; the profile query below still blocks disabled accounts immediately.
  const userId = (await supabase.auth.getClaims()).data?.claims.sub;
  if (!userId) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, full_name, is_active, must_change_password")
    .eq("id", userId)
    .maybeSingle();
  if (!profile?.is_active) return null;

  let memberId: string | null = null;
  let trainerId: string | null = null;
  if (profile.role === "member") {
    memberId = (await supabase.from("members").select("id").eq("profile_id", userId).maybeSingle()).data?.id ?? null;
  } else if (profile.role === "trainer") {
    trainerId = (await supabase.from("trainers").select("id").eq("profile_id", userId).maybeSingle()).data?.id ?? null;
  }
  return {
    userId,
    role: profile.role as Role,
    name: profile.full_name,
    mustChangePassword: profile.must_change_password,
    memberId,
    trainerId,
  };
});

export const homeFor = (role: Role) => (role === "member" ? "/me" : "/dashboard");

/** Use at the top of every protected page and server action. */
export async function requireRole(...roles: Role[]): Promise<Session> {
  const session = await getSession();
  // A signed-in account without an active profile must be signed out, or /login would loop back here.
  if (!session) redirect("/login?disabled=1");
  if (session.mustChangePassword) redirect("/change-password");
  if (roles.length && !roles.includes(session.role)) redirect(homeFor(session.role));
  return session;
}
