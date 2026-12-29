"use client";
import { startTransition, useActionState } from "react";
import { Loader2 } from "lucide-react";
import { importMembers, type ImportState } from "@/app/actions/members";
import { useI18n } from "./i18n-provider";

const SAMPLE =
  "name,phone,gender,dob,address,joined,plan,start_date,end_date,paid,due,consent\r\n" +
  "Sample Name,9876543210,male,15/08/1998,Sample address,01/10/2026,Quarterly,,31/12/2026,3000,0,yes\r\n";

export function ImportForm() {
  const { t } = useI18n();
  const [state, dispatch, pending] = useActionState(importMembers, {} as ImportState);
  return (
    <div className="card max-w-3xl space-y-3 text-sm">
      <p>{t.importer.help}</p>
      <p className="text-muted">{t.importer.columns}</p>
      <p className="text-muted">{t.importer.dates}</p>
      <p className="text-muted">{t.importer.money}</p>
      <a className="btn btn-sm" download="members-sample.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent(SAMPLE)}`}>{t.importer.sample}</a>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => dispatch(data));
        }}
        className="flex flex-wrap items-end gap-3"
      >
        <label className="block">
          <span className="label">{t.importer.file}</span>
          <input className="input" type="file" name="file" accept=".csv,text/csv" required />
        </label>
        <button className="btn btn-primary" disabled={pending}>
          {pending && <Loader2 className="size-4 animate-spin" />}{t.importer.submit}
        </button>
      </form>
      {state.error && <p role="alert" className="tone-bad rounded-xl px-3 py-2 font-medium">{state.error}</p>}
      {state.message && <p role="status" className="tone-good rounded-xl px-3 py-2 font-medium">{state.message}</p>}
      {!!state.report?.length && (
        <ul className="max-h-60 overflow-y-auto rounded-xl bg-surface-2 p-3 text-xs">
          {state.report.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
    </div>
  );
}
