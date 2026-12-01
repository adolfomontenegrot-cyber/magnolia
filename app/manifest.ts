import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Magnolia Derm · Centro de Estética & Bienestar",
    short_name: "Magnolia Derm",
    description: "Reserva tu hora en Magnolia Derm y recibe recordatorios de tus citas.",
    start_url: "/?app=1",
    scope: "/",
    display: "standalone",
    background_color: "#FAF6F4",
    theme_color: "#8E5D58",
    lang: "es-CL",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
