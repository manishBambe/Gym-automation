import "server-only";
import type { Dictionary } from "./i18n";
import { getT } from "./i18n/server";

export type ActionState = { ok?: boolean; error?: string; message?: string; secret?: { text: string; link?: string } };

/** An expected failure whose message is a key of the `errors` dictionary. */
export class UserError extends Error {
  constructor(public key: keyof Dictionary["errors"]) {
    super(key);
  }
}

type DbError = { message: string; code?: string } | null;

/** Turns a database error into a UserError the person can act on. */
export function check<T>(result: { data: T; error: DbError }): NonNullable<T> {
  const { error } = result;
  // .single() queries without an error always return a row; other callers ignore the value.
  if (!error) return result.data as NonNullable<T>;
  if (error.code === "23505" && /phone/.test(error.message)) throw new UserError("duplicatePhone");
  if (error.code === "42501") throw new UserError("forbidden");
  const known = error.message.match(/^([a-z_]+)$/)?.[1];
  if (known) throw new UserError(known as keyof Dictionary["errors"]);
  console.error("database error", error.code, error.message);
  throw new UserError("generic");
}

/** Wraps a server action so failures come back as translated text instead of a crash page. */
export async function run(work: (t: Dictionary) => Promise<ActionState | void>): Promise<ActionState> {
  const { t } = await getT();
  try {
    return (await work(t)) ?? { ok: true, message: t.common.saved };
  } catch (e) {
    // redirect() and notFound() work by throwing; Next must see those.
    if (e && typeof e === "object" && "digest" in e) throw e;
    if (e instanceof UserError) return { ok: false, error: t.errors[e.key] ?? t.errors.generic };
    if (e && typeof e === "object" && "issues" in e) {
      const badPhone = (e as { issues: { message: string }[] }).issues.some((i) => i.message === "badPhone");
      return { ok: false, error: badPhone ? t.errors.badPhone : t.errors.invalid };
    }
    console.error(e);
    return { ok: false, error: t.errors.generic };
  }
}
