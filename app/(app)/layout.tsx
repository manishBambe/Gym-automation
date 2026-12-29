import { Shell } from "@/components/shell";
import { requireRole } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireRole();
  return <Shell role={session.role} userName={session.name}>{children}</Shell>;
}
