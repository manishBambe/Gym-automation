import { describe, expect, it } from "vitest";
import { parseCsv, parseDate, toCsv } from "../lib/csv";
import { daysBetween, todayIST } from "../lib/format";
import { en } from "../lib/i18n/en";
import { hi } from "../lib/i18n/hi";
import { upiLink, whatsappLink } from "../lib/links";
import { loginEmail, normalizePhone } from "../lib/phone";

describe("phone", () => {
  it("accepts the ways Indians type a mobile number", () => {
    for (const input of ["9876543210", "098765 43210", "+91 98765-43210", "919876543210"]) {
      expect(normalizePhone(input)).toBe("919876543210");
    }
  });
  it("rejects bad numbers", () => {
    for (const input of ["", "12345", "1234567890", "98765432101234567"]) expect(normalizePhone(input)).toBeNull();
  });
  it("maps a phone login to the same address every time", () => {
    expect(loginEmail("98765 43210")).toBe(loginEmail("+919876543210"));
    expect(loginEmail("Owner@Example.com")).toBe("owner@example.com");
    expect(loginEmail("Owner.One")).toBe("owner.one@user.fitnesswarrior.invalid");
    expect(loginEmail("12345")).toBeNull();
    expect(loginEmail("a b")).toBeNull();
  });
});

describe("csv", () => {
  it("parses quoted fields and skips blank lines", () => {
    expect(parseCsv('﻿name,address\r\n"A, B","said ""hi"""\r\n\r\n')).toEqual([["name", "address"], ["A, B", 'said "hi"']]);
  });
  it("reads Indian and ISO dates and rejects impossible ones", () => {
    expect(parseDate("31/12/2026")).toBe("2026-12-31");
    expect(parseDate("2026-1-5")).toBe("2026-01-05");
    expect(parseDate("31/02/2026")).toBeNull();
    expect(parseDate("12/31/2026")).toBeNull();
  });
  it("neutralises spreadsheet formulas in exports", () => {
    expect(toCsv([["=HYPERLINK(1)", -5]])).toContain("'=HYPERLINK(1),-5");
  });
});

describe("dates", () => {
  it("uses the Indian calendar day", () => {
    expect(todayIST(new Date("2026-12-30T19:00:00Z"))).toBe("2026-12-31");
    expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
  });
});

describe("links", () => {
  it("builds UPI and WhatsApp links", () => {
    expect(upiLink({ upiId: "gym@upi", payee: "Fitness Warrior", amount: 500, note: "FW-0001" }))
      .toBe("upi://pay?pa=gym%40upi&pn=Fitness%20Warrior&am=500.00&cu=INR&tn=FW-0001");
    expect(whatsappLink("919876543210", "a b&c")).toBe("https://wa.me/919876543210?text=a%20b%26c");
  });
});

describe("translations", () => {
  const flatten = (value: object, prefix = ""): [string, string][] =>
    Object.entries(value).flatMap(([k, v]) =>
      typeof v === "string" ? [[prefix + k, v] as [string, string]] : flatten(v, `${prefix}${k}.`));

  it("keeps the same placeholders in Hindi and English", () => {
    const hindi = new Map(flatten(hi));
    const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const [key, english] of flatten(en)) {
      expect(hindi.get(key), key).toBeTruthy();
      expect(names(hindi.get(key)!), key).toBe(names(english));
    }
  });
});
