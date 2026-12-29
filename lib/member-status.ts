import type { Tone } from "@/components/ui";
import { daysBetween, todayIST } from "./format";
import type { Dictionary } from "./i18n";

export type MemberStatusKey = "active" | "expiring" | "expired" | "frozen" | "none" | "archived";

export function memberStatus(m: { archived_at: string | null; membership_end: string | null; frozen_until: string | null }): MemberStatusKey {
  const today = todayIST();
  if (m.archived_at) return "archived";
  if (!m.membership_end) return "none";
  if (m.membership_end < today) return "expired";
  if (m.frozen_until && m.frozen_until >= today) return "frozen";
  return daysBetween(today, m.membership_end) <= 7 ? "expiring" : "active";
}

const TONES: Record<MemberStatusKey, Tone> = {
  active: "good", expiring: "warn", expired: "bad", frozen: "neutral", none: "neutral", archived: "neutral",
};

export function statusBadge(m: Parameters<typeof memberStatus>[0], t: Dictionary) {
  const key = memberStatus(m);
  const label = t.members[`status${key[0].toUpperCase()}${key.slice(1)}` as "statusActive"];
  return { key, label, tone: TONES[key] };
}
