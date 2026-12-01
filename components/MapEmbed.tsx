"use client";
import { useState } from "react";

/** El mapa de Google se carga solo si la persona lo pide (así no se cargan cookies de Google sin permiso). */
export default function MapEmbed({ address }: { address: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="map-frame">
      {show ? (
        <iframe title={`Mapa: ${address}`} src={`https://www.google.com/maps?q=${encodeURIComponent(address)}&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
      ) : (
        <button type="button" className="map-placeholder" onClick={() => setShow(true)}>
          <svg viewBox="0 0 24 24" width="34" height="34" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z" /></svg>
          <b>Ver mapa</b>
          <small>Se carga desde Google Maps</small>
        </button>
      )}
    </div>
  );
}
