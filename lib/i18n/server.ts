import "server-only";
import { cookies } from "next/headers";
import { asLocale, dictionaries, LOCALE_COOKIE } from "./index";

export async function getT() {
  const locale = asLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return { locale, t: dictionaries[locale] };
}
