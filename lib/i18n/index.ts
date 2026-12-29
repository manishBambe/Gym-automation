import { en, type Dictionary } from "./en";
import { hi } from "./hi";

export type { Dictionary };
export type Locale = "en" | "hi";
export const LOCALE_COOKIE = "fw_locale";
export const dictionaries: Record<Locale, Dictionary> = { en, hi };
export const asLocale = (v: unknown): Locale => (v === "hi" ? "hi" : "en");

/** Fills {placeholders}. */
export function fill(text: string, vars: Record<string, string | number>): string {
  return text.replace(/\{(\w+)\}/g, (all, key) => (key in vars ? String(vars[key]) : all));
}
