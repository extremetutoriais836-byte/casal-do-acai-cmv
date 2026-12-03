import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

/**
 * Manrope, a fonte da marca Locus (licença OFL — ver app/fonts/OFL.txt).
 * Servida pelo próprio app: sem pedido a Google Fonts, sem piscar.
 * Não há arquivo 800; `font-extrabold` cai no 700, que é o mais pesado.
 */
const manrope = localFont({
  src: [
    { path: "./fonts/manrope-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/manrope-500.woff2", weight: "500", style: "normal" },
    { path: "./fonts/manrope-600.woff2", weight: "600", style: "normal" },
    { path: "./fonts/manrope-700.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-manrope",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Calculadora de CMV · Locus",
  description:
    "A calculadora de custo (CMV) e preço do seu copo de açaí, da Locus Company. Descubra quanto custa e por quanto vender cada tamanho no iFood.",
  applicationName: "Locus · Calculadora de CMV",
};

export const viewport: Viewport = {
  themeColor: "#252526",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={manrope.variable}>
      <body className="antialiased">{children}</body>
    </html>
  );
}
