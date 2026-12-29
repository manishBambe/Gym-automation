import { redirect } from "next/navigation";
import { getT } from "@/lib/i18n/server";
import { configured } from "@/lib/supabase/env";

export default async function Setup() {
  if (configured) redirect("/");
  const { t } = await getT();
  return (
    <main className="grid min-h-dvh place-items-center p-5">
      <div className="card max-w-md">
        <h1 className="text-2xl font-bold uppercase">{t.setup.title}</h1>
        <p className="mt-2 text-sm text-muted">{t.setup.body}</p>
      </div>
    </main>
  );
}
