import type { Metadata } from "next";
import { Cormorant_Garamond, Jost } from "next/font/google";
import "./maka.css";

const serif = Cormorant_Garamond({ weight: ["500", "600"], style: ["normal", "italic"], subsets: ["latin"], variable: "--mk-serif" });
const sans = Jost({ weight: ["400", "500", "600"], subsets: ["latin"], variable: "--mk-sans" });

export const metadata: Metadata = {
  title: "Dra. Makarena Berenguela · Medicina estética en Viña del Mar",
  description: "Cirujano dentista dedicada a la estética de cara y cuello en Viña del Mar. Toxina, calidad de piel, rellenos con ecografía, Rejuran e hilos PDO. Reserva tu evaluación online.",
  icons: { icon: "/img/maka/logo-mb.png" },
  openGraph: { title: "Dra. Makarena Berenguela", description: "Primero miro, después inyecto. Medicina estética de cara y cuello en Viña del Mar.", images: ["/img/maka/hero.jpg"], locale: "es_CL" },
};

export default function MakaLayout({ children }: { children: React.ReactNode }) {
  return <div className={`mk ${serif.variable} ${sans.variable}`}>{children}</div>;
}
