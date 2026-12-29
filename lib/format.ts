import type { Locale } from "./i18n";

const TZ = "Asia/Kolkata";
const tag = (l: Locale) => (l === "hi" ? "hi-IN" : "en-IN");

/** Today's date in India as YYYY-MM-DD. */
export function todayIST(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

export function money(value: number | string | null | undefined, locale: Locale): string {
  return new Intl.NumberFormat(tag(locale), { style: "currency", currency: "INR", maximumFractionDigits: 2, minimumFractionDigits: 0 })
    .format(Number(value ?? 0));
}

/** Formats a date (YYYY-MM-DD) or timestamp in Indian time. */
export function date(value: string | null | undefined, locale: Locale, opts?: Intl.DateTimeFormatOptions): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, day: "numeric", month: "short", year: "numeric", ...opts })
    .format(new Date(value.length === 10 ? `${value}T12:00:00+05:30` : value));
}

export function time(value: string | null | undefined, locale: Locale): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(tag(locale), { timeZone: TZ, hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export function dateTime(value: string | null | undefined, locale: Locale): string {
  if (!value) return "—";
  return `${date(value, locale, { year: undefined })}, ${time(value, locale)}`;
}
