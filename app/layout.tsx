import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Inter, Noto_Sans_Devanagari } from "next/font/google";
import { cookies } from "next/headers";
import { Toaster } from "@/components/form";
import { I18nProvider } from "@/components/i18n-provider";
import { getT } from "@/lib/i18n/server";
import "./globals.css";

const body = Inter({ subsets: ["latin"], variable: "--font-body" });
const head = Barlow_Condensed({ subsets: ["latin"], weight: ["600", "700"], variable: "--font-head" });
const hindi = Noto_Sans_Devanagari({ subsets: ["devanagari"], variable: "--font-hindi" });

export const metadata: Metadata = {
  title: { default: "Fitness Warrior", template: "%s · Fitness Warrior" },
  description: "Gym management and automated CRM",
  robots: { index: false, follow: false },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#18171b" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { locale, t } = await getT();
  const dark = (await cookies()).get("fw_theme")?.value === "dark";
  return (
    <html lang={locale} className={`${body.variable} ${head.variable} ${hindi.variable}${dark ? " dark" : ""}`} suppressHydrationWarning>
      <body>
        <I18nProvider t={t} locale={locale}>
          {children}
          <Toaster />
        </I18nProvider>
      </body>
    </html>
  );
}
