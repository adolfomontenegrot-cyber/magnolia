import Link from "next/link";
import { CLINIC_ADDRESS, clinicWhatsapp, mapsUrl } from "@/lib/clinic";
import { CookieSettingsLink } from "./CookieBanner";
import { getSettings } from "@/lib/db";
import { summarizeHours } from "@/lib/catalog";

const hoursSummary = async () => summarizeHours((await getSettings()).hours);

export function SiteHeader({ compact = false }: { compact?: boolean }) {
  const wa = clinicWhatsapp();
  return (
    <>
      {!compact && (
        <div className="topbar">
          <div className="wrap">
            <a href={mapsUrl()} target="_blank" rel="noopener">
              <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>
              {CLINIC_ADDRESS}
            </a>
            {wa && (
              <a href={wa.href} target="_blank" rel="noopener">
                <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.6 14.2c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1-.4-.1-1-.3-1.7-.6-3-1.3-4.9-4.3-5.1-4.5-.1-.2-1.2-1.6-1.2-3.1s.8-2.2 1.1-2.5c.3-.3.6-.4.8-.4h.6c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.3 0 .5l-.3.5-.4.5c-.1.1-.3.3-.1.6.2.3.7 1.2 1.6 2 1.1 1 2 1.3 2.3 1.4.3.2.5.1.6-.1l.9-1c.2-.3.4-.2.6-.1l2 1c.3.1.5.2.5.3.1.2.1.8-.2 1.5Z" /></svg>
                {wa.label}
              </a>
            )}
          </div>
        </div>
      )}
      <header className="site">
        <div className="wrap">
          <Link className="logo" href="/" aria-label="ALBAR, inicio">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-light" src="/brand/wordmark-dark.png" alt="ALBAR Clínica Odontológica" width={123} height={46} />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img className="on-dark" src="/brand/wordmark-white.png" alt="ALBAR Clínica Odontológica" width={123} height={46} />
          </Link>
          {!compact && (
            <nav className="main" aria-label="Principal">
              <a href="/?cat=armonizacion#tratamientos">Armonización orofacial</a>
              <a href="/#tratamientos">Estéticos</a>
              <a href="/#dentales">Dental</a>
              <a href="/#equipo">Equipo</a>
              <a href="/#contacto">Contacto</a>
            </nav>
          )}
          <Link className="btn btn-primary" href="/reservar">Reservar hora</Link>
        </div>
      </header>
    </>
  );
}

export async function SiteFooter() {
  const hours = await hoursSummary();
  return (
    <footer className="site" id="contacto">
      <div className="wrap">
        <div className="cols">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/logo-white.png" alt="ALBAR Clínica Odontológica" width={170} height={107} />
            <p style={{ opacity: 0.75, fontSize: 14, maxWidth: "34ch" }}>Clínica dental y estética. Odontología, armonización orofacial y labios.</p>
          </div>
          <div>
            <h4>Tratamientos</h4>
            <ul>
              <li><a href="/?cat=nariz#tratamientos">Rinomodelación</a></li>
              <li><a href="/?cat=labios#tratamientos">Labios</a></li>
              <li><a href="/?cat=armonizacion#tratamientos">Ácido hialurónico</a></li>
              <li><a href="/#dentales">Dental</a></li>
            </ul>
          </div>
          <div>
            <h4>Contacto</h4>
            <ul>
              <li>{process.env.NEXT_PUBLIC_WHATSAPP_LABEL || "WhatsApp: por confirmar"}</li>
              <li>{process.env.NEXT_PUBLIC_EMAIL || "Correo: por confirmar"}</li>
              <li>{CLINIC_ADDRESS}</li>
            </ul>
          </div>
          <div>
            <h4>Horario</h4>
            <ul>
              {hours.map(l => <li key={l}>{l}</li>)}
            </ul>
          </div>
        </div>
        <div className="legal">
          <span>© {new Date().getFullYear()} ALBAR Clínica Dental y Estética</span>
          <span>Los resultados varían según cada paciente. Tratamientos realizados por profesionales de la salud.</span>
          <span style={{ display: "flex", gap: 16, flexWrap: "wrap" }}><a href="/privacidad">Política de privacidad</a><CookieSettingsLink /><a href="/mi-ficha">Mi ficha</a><a href="/panel" rel="nofollow">Acceso equipo</a></span>
        </div>
      </div>
    </footer>
  );
}
