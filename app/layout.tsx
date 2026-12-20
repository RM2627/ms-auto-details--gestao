import type { Metadata, Viewport } from "next";
import "./globals.css";
import { sitePath } from "@/lib/site-path";
import { Toaster } from "@/components/ui/sonner";
import { RegisterServiceWorker } from "@/components/install-app";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: "MS AUTO DETAILS — Gestão",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "MS Gestão", statusBarStyle: "black" },
  referrer: "no-referrer",
  description: "Clientes, veículos, orçamentos, agenda, ordens de serviço, vistorias e financeiro da MS AUTO DETAILS em um só lugar.",
  openGraph: {
    title: "MS AUTO DETAILS — Gestão",
    description: "Gestão do negócio em um só lugar.",
    images: [{ url: sitePath("/og.png"), width: 1200, height: 630, alt: "MS AUTO DETAILS — Gestão" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "MS AUTO DETAILS — Gestão",
    description: "Gestão do negócio em um só lugar.",
    images: [sitePath("/og.png")],
  },
  icons: {
    icon: sitePath("/marca/icone-64.png"),
    shortcut: sitePath("/marca/icone-64.png"),
    apple: sitePath("/apple-touch-icon.png"),
  },
};

export const viewport: Viewport = { themeColor: "#0a0a0a", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}<Toaster position="top-center" richColors closeButton /><RegisterServiceWorker /></body>
    </html>
  );
}
