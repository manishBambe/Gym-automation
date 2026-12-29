import { z } from "zod";
import { normalizePhone } from "./phone";

/** FormData to plain object; empty strings become undefined so optional fields stay optional. */
export function fields(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of form.entries()) {
    if (typeof value === "string" && value.trim() !== "" && !key.startsWith("$")) out[key] = value.trim();
  }
  return out;
}

export const uuid = z.string().uuid();
export const text = z.string().trim().max(500);
export const name = z.string().trim().min(2).max(120);
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const amount = z.coerce.number().min(0).max(10_000_000).multipleOf(0.01);
export const phone = z.string().transform((value, ctx) => {
  const normal = normalizePhone(value);
  if (!normal) {
    ctx.addIssue({ code: "custom", message: "badPhone" });
    return z.NEVER;
  }
  return normal;
});
export const checkbox = z.string().optional().transform((v) => v === "on");
