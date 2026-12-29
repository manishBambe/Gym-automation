import { CheckIn } from "@/components/check-in";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function CheckInPage() {
  await requireRole("admin", "trainer");
  const { t } = await getT();
  return (
    <>
      <PageHeader title={t.checkin.title} />
      <CheckIn />
    </>
  );
}
