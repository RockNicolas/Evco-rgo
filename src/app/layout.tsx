import type { Metadata } from "next";
import { Barlow, Barlow_Semi_Condensed, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import "./globals.css";

const titulo = Barlow({
  variable: "--fonte-titulo",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const texto = Barlow_Semi_Condensed({
  variable: "--fonte-texto",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "EVCO",
  description: "Custos, receitas e margem das obras em um só lugar.",
  icons: {
    icon: [{ url: "/logo-evco.svg", type: "image/svg+xml" }],
    apple: [{ url: "/logo-evco.png" }],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="pt-BR"
      className={`${titulo.variable} ${texto.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <TooltipProvider>{children}</TooltipProvider>
        <Toaster richColors position="top-right" />
      </body>
    </html>
  );
}
