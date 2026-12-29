export function whatsappLink(phone: string, text = ""): string {
  return `https://wa.me/${phone}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function upiLink(opts: { upiId: string; payee: string; amount: number; note: string }): string {
  const q = new URLSearchParams({ pa: opts.upiId, pn: opts.payee, am: opts.amount.toFixed(2), cu: "INR", tn: opts.note });
  // UPI apps expect %20, not "+", for spaces.
  return `upi://pay?${q.toString().replace(/\+/g, "%20")}`;
}
