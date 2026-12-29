"use client";
import { Printer } from "lucide-react";
import { useI18n } from "./i18n-provider";

export function PrintButton() {
  const { t } = useI18n();
  return <button className="btn" onClick={() => window.print()}><Printer className="size-4" />{t.common.print}</button>;
}
