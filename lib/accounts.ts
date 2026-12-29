import "server-only";
import { randomInt } from "node:crypto";
import { UserError } from "./actions";
import { loginEmail } from "./phone";
import { serviceClient } from "./supabase/admin";

// No 0/O or 1/l/I, so it can be read out at the front desk.
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const tempPassword = () => Array.from({ length: 10 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

function admin() {
  const client = serviceClient();
  if (!client) throw new UserError("serviceKey");
  return client;
}

/** Creates an auth user plus its profile. Callers must already have checked requireRole("admin"). */
export async function createLogin(input: { phone: string; fullName: string; role: "member" | "trainer" }) {
  const client = admin();
  const password = tempPassword();
  const { data, error } = await client.auth.admin.createUser({
    email: loginEmail(input.phone)!,
    password,
    email_confirm: true,
  });
  if (error) throw new UserError(/already|registered|exists/i.test(error.message) ? "duplicatePhone" : "generic");
  const profile = await client.from("profiles").insert({
    id: data.user.id, role: input.role, full_name: input.fullName, phone: input.phone, must_change_password: true,
  });
  if (profile.error) {
    await client.auth.admin.deleteUser(data.user.id);
    throw new UserError("generic");
  }
  return { userId: data.user.id, password };
}

export async function resetLogin(userId: string) {
  const client = admin();
  const password = tempPassword();
  const { error } = await client.auth.admin.updateUserById(userId, { password });
  if (error) throw new UserError("generic");
  await client.from("profiles").update({ must_change_password: true }).eq("id", userId);
  return password;
}

/** Keeps the login identifier in step when an admin corrects a phone number. */
export async function changeLoginPhone(userId: string, phone: string) {
  const client = admin();
  const { error } = await client.auth.admin.updateUserById(userId, { email: loginEmail(phone)!, email_confirm: true });
  if (error) throw new UserError("duplicatePhone");
  await client.from("profiles").update({ phone }).eq("id", userId);
}

export async function deleteLogin(userId: string) {
  await admin().auth.admin.deleteUser(userId);
}
