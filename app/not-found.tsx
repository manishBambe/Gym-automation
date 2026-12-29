import Link from "next/link";
import { getT } from "@/lib/i18n/server";

export default async function NotFound() {
  const { t } = await getT();
  return (
    <main className="grid min-h-[60dvh] place-items-center p-5 text-center">
      <div>
        <h1 className="text-2xl font-bold uppercase">{t.errors.notFound}</h1>
        <Link className="btn btn-primary mt-4" href="/">{t.errors.home}</Link>
      </div>
    </main>
  );
}
