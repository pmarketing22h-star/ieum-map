import type { Metadata, Viewport } from "next";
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
  title: "I:EUM",
  description:
    "취향이 닿는 곳, 인연이 시작되는 곳. 장소·취향·사람이 이어지는 I:EUM.",
};

/** Phase 9.1 — iPhone notch / home-indicator safe-area via viewport-fit=cover. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fff8ea",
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
