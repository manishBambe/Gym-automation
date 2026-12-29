"use client";
import { createContext, useContext } from "react";
import type { Dictionary, Locale } from "@/lib/i18n";

const Ctx = createContext<{ t: Dictionary; locale: Locale } | null>(null);

export function I18nProvider({ t, locale, children }: { t: Dictionary; locale: Locale; children: React.ReactNode }) {
  return <Ctx.Provider value={{ t, locale }}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const value = useContext(Ctx);
  if (!value) throw new Error("I18nProvider missing");
  return value;
}
