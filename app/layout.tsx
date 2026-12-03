import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Calculadora de CMV · Locus",
  description:
    "A calculadora de custo (CMV) e preço do seu copo de açaí, da Locus Company. Descubra quanto custa e por quanto vender cada tamanho no iFood.",
  applicationName: "Locus · Calculadora de CMV",
};

export const viewport: Viewport = {
  themeColor: "#0E1A3A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR">
      <body className="antialiased">{children}</body>
    </html>
  );
}
