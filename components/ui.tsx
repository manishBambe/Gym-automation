import Link from "next/link";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-3xl font-bold uppercase leading-tight">{title}</h1>
        {subtitle && <p className="mt-0.5 max-w-2xl text-sm text-muted">{subtitle}</p>}
      </div>
      {children && <div className="no-print flex flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}

export function Section({ title, action, children, className = "" }: {
  title: string; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, href, icon: Icon, tone = "neutral" }: {
  label: string; value: React.ReactNode; hint?: string; href?: string; icon: LucideIcon; tone?: Tone;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-semibold text-muted">{label}</p>
        <span className={`tone-${tone} grid size-8 shrink-0 place-items-center rounded-lg`}><Icon className="size-4" aria-hidden /></span>
      </div>
      <p className="font-display mt-1 text-3xl font-bold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
    </>
  );
  return href
    ? <Link href={href} className="card block transition hover:-translate-y-0.5 hover:border-accent">{body}</Link>
    : <div className="card">{body}</div>;
}

export type Tone = "good" | "warn" | "bad" | "accent" | "neutral";

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return <span className={`badge tone-${tone}`}>{children}</span>;
}

export function EmptyState({ icon: Icon, title, hint, children }: {
  icon: LucideIcon; title: string; hint?: string; children?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-10 text-center">
      <span className="tone-accent mb-3 grid size-12 place-items-center rounded-2xl"><Icon className="size-6" aria-hidden /></span>
      <p className="font-semibold">{title}</p>
      {hint && <p className="mt-1 max-w-sm text-sm text-muted">{hint}</p>}
      {children && <div className="mt-4 flex gap-2">{children}</div>}
    </div>
  );
}

export function Field({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

export function Avatar({ name }: { name: string }) {
  const initials = name.split(/\s+/).map((p) => p[0]).filter(Boolean).slice(0, 2).join("").toUpperCase();
  return (
    <span aria-hidden className="font-display grid size-10 shrink-0 place-items-center rounded-xl bg-ink text-sm font-bold text-bg">
      {initials}
    </span>
  );
}

export function Pager({ page, hasMore, params, labels }: {
  page: number; hasMore: boolean; params: Record<string, string | undefined>; labels: { previous: string; next: string };
}) {
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, v);
    q.set("page", String(p));
    return `?${q}`;
  };
  if (page === 1 && !hasMore) return null;
  return (
    <nav className="mt-4 flex justify-end gap-2">
      {page > 1 && <Link className="btn btn-sm" href={href(page - 1)}>{labels.previous}</Link>}
      {hasMore && <Link className="btn btn-sm" href={href(page + 1)}>{labels.next}</Link>}
    </nav>
  );
}
