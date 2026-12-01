import type { Metadata, Viewport } from "next";
import CookieBanner from "@/components/CookieBanner";
import InstallBanner from "@/components/InstallBanner";
import MetaPixel from "@/components/MetaPixel";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#375a3b" },
    { media: "(prefers-color-scheme: dark)", color: "#131d16" },
  ],
};

const TITLE = "ALBAR Clínica Dental y Estética";
const DESCRIPTION = "Rinomodelación, labios, ácido hialurónico y odontología en Viña del Mar. Reserva tu hora online.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BASE_URL || "http://localhost:3000"),
  title: TITLE,
  description: DESCRIPTION,
  // Vista previa al compartir el enlace por WhatsApp, Instagram o Facebook.
  openGraph: { title: TITLE, description: DESCRIPTION, siteName: "ALBAR", locale: "es_CL", type: "website", images: [{ url: "/brand/hero.jpg", width: 900, height: 900 }] },
  appleWebApp: { capable: true, title: "ALBAR", statusBarStyle: "default" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CL">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Fahkwang:wght@300;400;500;600&family=Italiana&display=swap"
        />
      </head>
      <body>
        {children}
        <InstallBanner />
        <MetaPixel />
        <CookieBanner />
      </body>
    </html>
  );
}
