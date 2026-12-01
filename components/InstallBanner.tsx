"use client";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { CONSENT_EVENT } from "@/lib/consent";
import { getConsent } from "@/lib/consent-client";
import { isIOS, isStandalone, registerSW } from "@/lib/pwa-client";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = "albar-install-dismissed";
const SNOOZE_DAYS = 14;

function snoozed() {
  try { const t = Number(localStorage.getItem(KEY)); return t > 0 && Date.now() - t < SNOOZE_DAYS * 864e5; } catch { return false; }
}

/** Aviso para instalar la app de ALBAR en el teléfono o computador. */
export default function InstallBanner() {
  const path = usePathname();
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);
  const [howTo, setHowTo] = useState(false);

  useEffect(() => {
    registerSW();
    if (isStandalone() || snoozed()) return;
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as PromptEvent); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", () => setShow(false));
    // Se muestra después de que la persona responda el aviso de cookies, para no taparlo.
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = () => { timer = setTimeout(() => { if (isIOS()) setIos(true); setShow(true); }, 2500); };
    const onConsent = () => { if (!timer) start(); };
    if (getConsent()) start(); else window.addEventListener(CONSENT_EVENT, onConsent);
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener(CONSENT_EVENT, onConsent); clearTimeout(timer); };
  }, []);

  const hidden = path.startsWith("/panel") || path.startsWith("/pago-simulado") || path.startsWith("/dra-berenguela");
  if (hidden || !show || (!prompt && !ios)) return null;

  const dismiss = () => { try { localStorage.setItem(KEY, String(Date.now())); } catch {} setShow(false); };
  const install = async () => {
    if (prompt) { await prompt.prompt(); await prompt.userChoice; setPrompt(null); setShow(false); }
    else setHowTo(true);
  };

  return (
    <div className="install" role="dialog" aria-label="Instalar la app de ALBAR">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/icon-192.png" alt="" width={48} height={48} />
      <div className="install-text">
        <b>Instala la app de ALBAR</b>
        {howTo ? (
          <span>En Safari toca <b>Compartir</b> <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-label="ícono compartir" style={{ verticalAlign: "-2px" }}><path d="M12 3v13M7 8l5-5 5 5" /><path d="M5 12v8h14v-8" /></svg> y luego <b>Agregar a inicio</b>.</span>
        ) : (
          <span>Reserva más rápido y recibe el recordatorio de tu hora.</span>
        )}
      </div>
      <div className="install-acts">
        {!howTo && <button className="btn btn-primary btn-sm" onClick={install}>Instalar</button>}
        <button className="btn btn-ghost btn-sm" onClick={dismiss}>{howTo ? "Entendido" : "Ahora no"}</button>
      </div>
    </div>
  );
}
