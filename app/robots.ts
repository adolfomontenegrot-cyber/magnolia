import type { MetadataRoute } from "next";
import { baseUrl } from "@/lib/clinic";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Páginas internas o con enlaces privados: no deben aparecer en Google.
      disallow: ["/panel", "/api", "/arriendo", "/reemplazo", "/pago-simulado", "/reservar/resultado", "/dra-berenguela/reservado", "/presupuesto", "/firmar", "/mi-hora"],
    },
    sitemap: `${baseUrl()}/sitemap.xml`,
  };
}
