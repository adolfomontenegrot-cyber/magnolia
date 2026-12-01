import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ALBAR Clínica Dental y Estética",
    short_name: "ALBAR",
    description: "Reserva tu hora en ALBAR y recibe recordatorios de tus citas.",
    start_url: "/?app=1",
    scope: "/",
    display: "standalone",
    background_color: "#f4f1eb",
    theme_color: "#375a3b",
    lang: "es-CL",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
