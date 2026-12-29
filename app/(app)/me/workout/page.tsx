import { PageHeader } from "@/components/ui";
import { WorkoutList, type Workout } from "@/components/workouts";
import { requireRole } from "@/lib/auth";
import { getT } from "@/lib/i18n/server";
import { db } from "@/lib/supabase/server";

export default async function MyWorkout() {
  const session = await requireRole("member");
  const { t } = await getT();
  const { data } = session.memberId
    ? await (await db()).from("workout_plans").select("id, title, goal, active, days").eq("member_id", session.memberId)
        .eq("active", true).order("created_at", { ascending: false })
    : { data: [] };
  return (
    <>
      <PageHeader title={t.nav.workout} />
      <WorkoutList plans={(data ?? []) as Workout[]} />
    </>
  );
}
