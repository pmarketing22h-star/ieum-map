import type { Metadata } from "next";
import { Figtree, Silkscreen, Syne } from "next/font/google";
import { AuthProviderGate } from "@/components/auth/AuthProviderGate";
import "./globals.css";

const syne = Syne({
  variable: "--font-syne",
  subsets: ["latin"],
  weight: ["600", "700", "800"],
});

const figtree = Figtree({
  variable: "--font-figtree",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const silkscreen = Silkscreen({
  variable: "--font-silkscreen",
  subsets: ["latin"],
  weight: ["400"],
});

export const metadata: Metadata = {
  title: "IEUM MAP",
  description: "서울 맵 소셜 룸 — IEUM PIXEL / WAVE",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ko"
      className={`${syne.variable} ${figtree.variable} ${silkscreen.variable} h-full`}
    >
      <body className="min-h-full">
        <AuthProviderGate>{children}</AuthProviderGate>
      </body>
    </html>
  );
}
