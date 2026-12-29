// Creates the first admin login.
//   npm run create-admin -- "Owner Name" 9876543210 "a-strong-password"
import { createClient } from "@supabase/supabase-js";
import { existsSync } from "node:fs";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const [name, identifier, password] = process.argv.slice(2);
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

function fail(message) {
  console.error(message);
  process.exit(1);
}
if (!name || !identifier || !password) fail('Usage: npm run create-admin -- "Name" <username, phone or email> "password"');
if (!url || !key) fail("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local first.");
if (password.length < 8) fail("Password must be at least 8 characters.");

let phone = null;
let email = identifier.trim().toLowerCase();
if (/^[a-z][a-z0-9._-]{2,30}$/.test(email)) {
  email = `${email}@user.fitnesswarrior.invalid`;
} else if (!email.includes("@")) {
  const digits = email.replace(/\D/g, "");
  phone = digits.length === 10 ? `91${digits}` : digits;
  if (!/^91[6-9]\d{9}$/.test(phone)) fail("Enter a valid 10-digit Indian mobile number or an email.");
  email = `${phone}@phone.fitnesswarrior.invalid`;
}

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true });
if (error) fail(`Could not create the login: ${error.message}`);
const profile = await supabase.from("profiles").insert({ id: data.user.id, role: "admin", full_name: name, phone });
if (profile.error) {
  await supabase.auth.admin.deleteUser(data.user.id);
  fail(`Could not create the profile: ${profile.error.message}`);
}
console.log(`Admin "${name}" created. Sign in with ${identifier}.`);
