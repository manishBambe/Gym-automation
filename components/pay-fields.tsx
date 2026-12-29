import type { Dictionary } from "@/lib/i18n";
import { Field } from "./ui";

export function MethodFields({ t }: { t: Dictionary }) {
  return (
    <>
      <Field label={t.members.method}>
        <select className="input" name="method" defaultValue="cash">
          <option value="cash">{t.payments.cash}</option>
          <option value="upi">{t.payments.upi}</option>
          <option value="online">{t.payments.online}</option>
        </select>
      </Field>
      <Field label={t.members.reference}><input className="input" name="reference" /></Field>
    </>
  );
}
