"use client";
import { MessageCircle } from "lucide-react";
import { whatsappLink } from "@/lib/links";
import { useI18n } from "./i18n-provider";

export function WhatsAppSend({ phone, text }: { phone: string; text: string }) {
  const { t } = useI18n();
  return (
    <a className="btn btn-sm btn-primary" href={whatsappLink(phone, text)} target="_blank" rel="noreferrer">
      <MessageCircle className="size-4" />{t.messages.send}
    </a>
  );
}
