import type { Metadata, Viewport } from "next";
import CookieBanner from "@/components/CookieBanner";
import InstallBanner from "@/components/InstallBanner";
import MetaPixel from "@/components/MetaPixel";
import "./globals.css";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#8E5D58" },
    { media: "(prefers-color-scheme: dark)", color: "#231817" },
  ],
};

const TITLE = "Magnolia Derm · Centro de Estética & Bienestar";
const DESCRIPTION = "Centro de Estética & Bienestar en Viña del Mar. Cosmetología, armonización orofacial y procedimientos en pabellón. Cada piel es un mundo diferente.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.BASE_URL || "http://localhost:3000"),
  title: TITLE,
  description: DESCRIPTION,
  // Vista previa al compartir el enlace por WhatsApp, Instagram o Facebook.
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    siteName: "Magnolia Derm",
    locale: "es_CL",
    type: "website",
    images: [{ url: "/brand/og-preview.png", width: 1200, height: 630 }],
  },
  appleWebApp: { capable: true, title: "Magnolia Derm", statusBarStyle: "default" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-CL">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,500;0,600;0,700;1,400;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap"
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
