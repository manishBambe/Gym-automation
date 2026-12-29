import { MemberForm } from "@/components/member-form";
import { PageHeader } from "@/components/ui";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";

export default async function NewMember() {
  await requireRole("admin");
  const { t } = await getT();
  return (
    <>
      <PageHeader title={t.members.new} />
      <div className="card max-w-3xl"><MemberForm /></div>
    </>
  );
}
