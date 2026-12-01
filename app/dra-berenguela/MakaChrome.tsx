import Link from "next/link";
import { CookieSettingsLink } from "@/components/CookieBanner";

/** Encabezado y pie de la web de la Maka, para sus páginas internas (reserva y confirmación). */
export function MakaHeader({ back = true }: { back?: boolean }) {
  return (
    <header className="mk-header">
      <div className="mk-wrap">
        <Link className="mk-brand" href="/dra-berenguela" aria-label="Dra. Makarena Berenguela, inicio">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/img/maka/logo-mb.png" alt="" width={45} height={42} />
          <span><b>Dra. Makarena Berenguela</b><small>Medicina estética</small></span>
        </Link>
        {back && <Link className="mk-btn mk-btn-line mk-btn-sm mk-back" href="/dra-berenguela">← Volver</Link>}
      </div>
    </header>
  );
}

export function MakaFooter() {
  return (
    <footer className="mk-footer" style={{ paddingBottom: 44 }}>
      <div className="mk-wrap">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/maka/logo-footer.png" alt="Dra. Makarena Berenguela, medicina estética" width={529} height={272} />
        <div style={{ display: "grid", gap: 6 }}>
          <span>7 Norte 645, oficina 906, Viña del Mar</span>
          <a href="https://www.instagram.com/dra.berenguela/" target="_blank" rel="noopener">Instagram @dra.berenguela</a>
          <span style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13, opacity: 0.8 }}><a href="/privacidad">Política de privacidad</a><CookieSettingsLink /></span>
        </div>
      </div>
    </footer>
  );
}
