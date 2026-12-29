import { redirect } from "next/navigation";
import { homeFor, requireRole } from "@/lib/auth";

export default async function Home() {
  const session = await requireRole();
  redirect(homeFor(session.role));
}
