"use client";
import { useI18n } from "@/components/i18n-provider";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const { t } = useI18n();
  return (
    <main className="grid min-h-[60dvh] place-items-center p-5 text-center">
      <div>
        <h1 className="text-2xl font-bold uppercase">{t.errors.title}</h1>
        <button className="btn btn-primary mt-4" onClick={reset}>{t.errors.retry}</button>
      </div>
    </main>
  );
}
