"use client";
import { useState } from "react";

/** Una fila de horario semanal: las horas aparecen solo si ese día se atiende. */
export default function HoursRow({ day, label, onLabel, offLabel, open, close }: { day: number; label: string; onLabel: string; offLabel: string; open?: string; close?: string }) {
  const [on, setOn] = useState(!!open);
  return (
    <div className="hours-row">
      <b style={{ fontWeight: 600 }}>{label}</b>
      <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}>
        <input type="checkbox" name={`on-${day}`} checked={on} onChange={e => setOn(e.target.checked)} /> {onLabel}
      </label>
      {on ? (
        <>
          <input className="input" type="time" name={`open-${day}`} defaultValue={open || "10:00"} aria-label={`Desde ${label}`} />
          <input className="input" type="time" name={`close-${day}`} defaultValue={close || "19:00"} aria-label={`Hasta ${label}`} />
        </>
      ) : <span className="muted" style={{ fontSize: 13, gridColumn: "span 2" }}>{offLabel}</span>}
    </div>
  );
}
