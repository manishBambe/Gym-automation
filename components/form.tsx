"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState } from "react";
import { Loader2, X } from "lucide-react";
import type { ActionState } from "@/lib/actions";
import { useI18n } from "./i18n-provider";

type Action = (prev: ActionState, form: FormData) => Promise<ActionState>;

const Pending = createContext(false);
const CloseModal = createContext<(() => void) | null>(null);

export const toast = (text: string, bad = false) =>
  window.dispatchEvent(new CustomEvent("fw-toast", { detail: { text, bad } }));

/** A server-action form that keeps typed values when the action reports an error. */
export function ActionForm({ action, children, className, keepValues = false }: {
  action: Action; children: React.ReactNode; className?: string; keepValues?: boolean;
}) {
  const [state, dispatch, pending] = useActionState(action, {} as ActionState);
  const close = useContext(CloseModal);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (!state.ok) return;
    if (state.message) toast(state.message);
    if (!keepValues) ref.current?.reset();
    if (!state.secret) close?.();
  }, [state, close, keepValues]);

  return (
    <form
      ref={ref}
      method="post"
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startTransition(() => dispatch(data));
      }}
    >
      <Pending.Provider value={pending}>{children}</Pending.Provider>
      {state.error && <p role="alert" className="tone-bad mt-3 rounded-xl px-3 py-2 text-sm font-medium">{state.error}</p>}
      {state.ok && state.secret && (
        <div role="status" className="tone-good mt-3 rounded-xl px-3 py-2 text-sm font-medium">
          <p className="break-words">{state.secret.text}</p>
          {state.secret.link && (
            <a className="btn btn-sm mt-2" href={state.secret.link} target="_blank" rel="noreferrer">WhatsApp</a>
          )}
        </div>
      )}
    </form>
  );
}

export function SubmitButton({ children, className = "btn btn-primary", name, value }: {
  children: React.ReactNode; className?: string; name?: string; value?: string;
}) {
  const pending = useContext(Pending);
  return (
    <button type="submit" className={className} disabled={pending} name={name} value={value}>
      {pending && <Loader2 className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

export function Modal({ label, title, children, className = "btn", icon }: {
  label: React.ReactNode; title: string; children: React.ReactNode; className?: string; icon?: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const [close] = useState(() => () => ref.current?.close());

  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
  }, [open]);

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{icon}{label}</button>
      {open && (
        <dialog
          ref={ref}
          onClose={() => setOpen(false)}
          aria-label={title}
          className="m-auto max-h-[92dvh] w-[min(36rem,calc(100vw-1.5rem))] rounded-2xl border border-line bg-surface p-0 text-left text-ink"
        >
          <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-surface px-5 py-3">
            <h2 className="text-lg font-semibold uppercase">{title}</h2>
            <button type="button" className="btn btn-sm" onClick={close} aria-label={t.common.close}><X className="size-4" /></button>
          </div>
          <div className="p-5">
            <CloseModal.Provider value={close}>{children}</CloseModal.Provider>
          </div>
        </dialog>
      )}
    </>
  );
}

export function Toaster() {
  const [items, setItems] = useState<{ id: number; text: string; bad: boolean }[]>([]);
  useEffect(() => {
    let id = 0;
    const show = (e: Event) => {
      const item = { id: ++id, ...(e as CustomEvent<{ text: string; bad: boolean }>).detail };
      setItems((all) => [...all, item]);
      setTimeout(() => setItems((all) => all.filter((x) => x.id !== item.id)), 3500);
    };
    window.addEventListener("fw-toast", show);
    return () => window.removeEventListener("fw-toast", show);
  }, []);
  return (
    <div aria-live="polite" className="no-print pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 lg:bottom-6">
      {items.map((i) => (
        <p key={i.id} className={`${i.bad ? "tone-bad" : "tone-good"} rounded-xl border border-line px-4 py-2 text-sm font-semibold shadow-lg`}>{i.text}</p>
      ))}
    </div>
  );
}
