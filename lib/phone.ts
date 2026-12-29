/** Stored form is country code + number, digits only (919876543210). Returns null if invalid. */
export function normalizePhone(input: string): string | null {
  let digits = input.replace(/[^\d+]/g, "");
  const international = digits.startsWith("+");
  digits = digits.replace(/\+/g, "");
  if (!international) {
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (digits.length === 10) {
      if (!/^[6-9]/.test(digits)) return null;
      digits = "91" + digits;
    } else if (!(digits.length === 12 && digits.startsWith("91"))) {
      return null;
    }
  }
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}

export function displayPhone(stored: string | null | undefined): string {
  if (!stored) return "—";
  if (stored.length === 12 && stored.startsWith("91")) return `${stored.slice(2, 7)} ${stored.slice(7)}`;
  return `+${stored}`;
}

/** Phone and username logins map to a synthetic address, so no paid SMS provider is needed. */
export function loginEmail(identifier: string): string | null {
  const value = identifier.trim().toLowerCase();
  if (value.includes("@")) return value;
  const phone = normalizePhone(value);
  if (phone) return `${phone}@phone.fitnesswarrior.invalid`;
  // A username: starts with a letter, so a mistyped phone number is never read as one.
  return /^[a-z][a-z0-9._-]{2,30}$/.test(value) ? `${value}@user.fitnesswarrior.invalid` : null;
}
