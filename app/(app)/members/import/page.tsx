import { ImportForm } from "@/components/import-form";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function ImportPage() {
  await requireRole("admin");
  const { t } = await getT();
  return (
    <>
      <PageHeader title={t.importer.title} />
      <ImportForm />
    </>
  );
}
