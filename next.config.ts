import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Permite subir fotos de hasta 5 MB desde el panel.
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  // Cabeceras de seguridad para todo el sitio.
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "SAMEORIGIN" }, // nadie puede meter el sitio (ni el panel) dentro de otra página
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" }, // los enlaces privados no se filtran a otros sitios
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        { key: "Strict-Transport-Security", value: "max-age=31536000" },
      ],
    }];
  },
};

export default nextConfig;
