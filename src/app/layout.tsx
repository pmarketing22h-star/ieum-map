import type { Metadata, Viewport } from "next";
import { Figtree, Silkscreen, Syne } from "next/font/google";
import { AuthProviderGate } from "@/components/auth/AuthProviderGate";
import { IeumPwaRoot } from "@/components/pwa/IeumPwaRoot";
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
  applicationName: "I:EUM",
  appleWebApp: {
    capable: true,
    title: "I:EUM",
    statusBarStyle: "default",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  other: {
    /** Phase 10 / 10.0.1 — classic + modern installable web-app hints for iOS. */
    "mobile-web-app-capable": "yes",
    "apple-mobile-web-app-capable": "yes",
  },
};

/** Phase 9.1 / 10 — safe-area + cream splash theme for standalone. */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fff8ea" },
    { media: "(prefers-color-scheme: dark)", color: "#1f5c3a" },
    { color: "#fff8ea" },
  ],
  colorScheme: "light",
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
      <body className="min-h-full ieum-body">
        <AuthProviderGate>{children}</AuthProviderGate>
        <IeumPwaRoot />
      </body>
    </html>
  );
}
