"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CONSENT_OPEN_EVENT } from "@/lib/consent";
import { getConsent, setConsent } from "@/lib/consent-client";

/** Aviso de cookies. El Pixel de Meta solo se carga si la persona acepta. */
export default function CookieBanner() {
  const path = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!getConsent()) setOpen(true);
    const reopen = () => setOpen(true);
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, []);

  if (!open || path.startsWith("/panel")) return null;
  const choose = (v: "all" | "necessary") => { setOpen(false); setConsent(v); };

  return (
    <div className="cookies" role="dialog" aria-label="Aviso de cookies">
      <p>
        Usamos cookies necesarias para que el sitio funcione. Si aceptas, también usamos cookies de Meta para medir nuestros
        anuncios y mostrarte publicidad de Magnolia Derm. <Link href="/privacidad#cookies">Más información</Link>
      </p>
      <div className="cookies-acts">
        <button className="btn btn-ghost btn-sm" onClick={() => choose("necessary")}>Solo necesarias</button>
        <button className="btn btn-primary btn-sm" onClick={() => choose("all")}>Aceptar</button>
      </div>
    </div>
  );
}

/** Enlace del pie de página para cambiar la elección. */
export function CookieSettingsLink({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <button type="button" className={className} style={{ background: "none", border: 0, padding: 0, color: "inherit", font: "inherit", textDecoration: "underline", cursor: "pointer", ...style }}
      onClick={() => window.dispatchEvent(new Event(CONSENT_OPEN_EVENT))}>
      Preferencias de cookies
    </button>
  );
}
