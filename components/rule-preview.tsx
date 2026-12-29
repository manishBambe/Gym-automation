"use client";
import { startTransition, useActionState } from "react";
import { Eye, Loader2 } from "lucide-react";
import { previewRule, type PreviewState } from "@/app/actions/admin";
import { useI18n } from "./i18n-provider";

export function RulePreview({ ruleKey }: { ruleKey: string }) {
  const { t } = useI18n();
  const [state, dispatch, pending] = useActionState(previewRule.bind(null, ruleKey), {} as PreviewState);
  const label: Record<string, string> = {
    will_send: t.automations.willSend, new_task: t.automations.newTask,
    no_opt_in: t.automations.noConsent, no_phone: t.automations.noPhone,
  };
  return (
    <div className="contents">
      <button type="button" className="btn btn-sm" disabled={pending} onClick={() => startTransition(() => dispatch(new FormData()))}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <Eye className="size-4" />}{t.automations.preview}
      </button>
      {state.error && <p role="alert" className="tone-bad w-full rounded-xl p-2 text-sm">{state.error}</p>}
      {state.ok && state.rows && (
        <div className="order-last w-full rounded-xl bg-surface-2 p-3" role="status">
          <p className="label">{t.automations.previewTitle} ({state.rows.length})</p>
          {!state.rows.length && <p className="text-sm text-muted">{t.automations.previewEmpty}</p>}
          <ul className="max-h-64 space-y-2 overflow-y-auto text-sm">
            {state.rows.map((r, i) => (
              <li key={i} className="rounded-lg bg-surface p-2">
                <p className="flex justify-between gap-2 font-semibold">
                  {r.recipient}
                  <span className={`badge ${r.status.startsWith("no_") ? "tone-warn" : "tone-good"}`}>{label[r.status] ?? r.status}</span>
                </p>
                <p className="text-xs text-muted">{r.detail}</p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
