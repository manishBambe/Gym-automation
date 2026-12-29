"use client";
import { Languages, SunMoon } from "lucide-react";
import { toggleLocale, toggleTheme } from "@/app/actions/auth";
import { useI18n } from "./i18n-provider";

export function Toggles({ className = "btn btn-sm" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <>
      <form action={toggleLocale}>
        <button className={className}><Languages className="size-4" aria-hidden />{t.nav.language}</button>
      </form>
      <form action={toggleTheme}>
        <button className={className} title={t.nav.theme} aria-label={t.nav.theme}><SunMoon className="size-4" aria-hidden /></button>
      </form>
    </>
  );
}
