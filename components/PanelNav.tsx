"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { logout } from "@/app/panel/actions";

type NavItem = { href: string; label: string; icon: string; match?: string[] };

const ADMIN_MAIN: NavItem[] = [
  { href: "/panel", label: "Agenda", icon: "cal" },
  { href: "/panel/pacientes", label: "Pacientes", icon: "users" },
  {
    href: "/panel/tratamientos",
    label: "Servicios/Productos",
    icon: "box",
    match: ["/panel/tratamientos", "/panel/inventario", "/panel/planes"],
  },
  { href: "/panel/presupuestos", label: "Presupuestos", icon: "doc" },
  {
    href: "/panel/ventas",
    label: "Ventas",
    icon: "chart",
    match: ["/panel/ventas", "/panel/recuperar"],
  },
  {
    href: "/panel/profesionales",
    label: "Configuración",
    icon: "gear",
    match: ["/panel/profesionales", "/panel/horario", "/panel/avisos"],
  },
];

const PRO_MAIN: NavItem[] = [
  { href: "/panel", label: "Agenda", icon: "cal" },
  { href: "/panel/pacientes", label: "Pacientes", icon: "users" },
  { href: "/panel/presupuestos", label: "Presupuestos", icon: "doc" },
  { href: "/panel/plantillas", label: "Plantillas", icon: "list" },
  { href: "/panel/mi-cuenta", label: "Configuración", icon: "gear" },
];

const ADMIN_SECTION_TABS: { group: string; items: { href: string; label: string }[] }[] = [
  {
    group: "Servicios y productos",
    items: [
      { href: "/panel/tratamientos", label: "Servicios" },
      { href: "/panel/inventario", label: "Productos" },
      { href: "/panel/planes", label: "Planes" },
    ],
  },
  {
    group: "Ventas",
    items: [
      { href: "/panel/ventas", label: "Ventas y pagos" },
      { href: "/panel/recuperar", label: "Recuperar pacientes" },
    ],
  },
  {
    group: "Configuración",
    items: [
      { href: "/panel/profesionales", label: "Profesionales" },
      { href: "/panel/horario", label: "Horario y abono" },
      { href: "/panel/avisos", label: "Avisos a la app" },
    ],
  },
];

function NavIcon({ name }: { name: string }) {
  const p = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (name) {
    case "cal": return <svg {...p}><rect x="3" y="4" width="18" height="17" rx="2" /><path d="M8 2v4M16 2v4M3 10h18" /></svg>;
    case "users": return <svg {...p}><circle cx="9" cy="8" r="3.5" /><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6" /><circle cx="17" cy="9" r="2.5" /><path d="M17 14.5c2.2 0 4 1.8 4 4" /></svg>;
    case "doc": return <svg {...p}><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></svg>;
    case "chart": return <svg {...p}><path d="M4 19h16M6 16l4-5 4 3 4-7" /></svg>;
    case "box": return <svg {...p}><path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z" /><path d="M12 12l9-4.5M12 12v9M12 12L3 7.5" /></svg>;
    case "list": return <svg {...p}><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></svg>;
    default: return <svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 01-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 010-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 012.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 014 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 010 4h-.09a1.65 1.65 0 00-1.51 1z" /></svg>;
  }
}

function initials(name: string) {
  const parts = name.replace(/^(Dra?\.?\s+)/i, "").trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts[1]?.[0] || parts[0]?.[1] || "")).toUpperCase() || "AL";
}

export function PanelSectionTabs({ role = "admin" }: { role?: "admin" | "pro" }) {
  const path = usePathname();
  if (role !== "admin") return null;
  const section = ADMIN_SECTION_TABS.find(s => s.items.some(i => path.startsWith(i.href)));
  if (!section) return null;
  return (
    <nav className="tabs" aria-label={section.group} style={{ marginBottom: 18 }}>
      {section.items.map(i => (
        <Link key={i.href} href={i.href} className="chip" aria-pressed={path.startsWith(i.href)}>
          {i.label}
        </Link>
      ))}
    </nav>
  );
}

export default function PanelNav({ role = "admin", userName = "Recepción" }: { role?: "admin" | "pro"; userName?: string }) {
  const path = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [open, setOpen] = useState(false);

  const main = role === "pro" ? PRO_MAIN : ADMIN_MAIN;
  const active = (item: NavItem) => {
    if (item.match) return item.match.some(m => path.startsWith(m));
    return item.href === "/panel" ? path === item.href : path.startsWith(item.href);
  };

  return (
    <>
      <div className="pnl-topbar">
        <button type="button" className="pnl-burger" onClick={() => setOpen(o => !o)} aria-label="Abrir menú" aria-expanded={open}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
        <Link className="pnl-brand" href="/panel" aria-label="Panel Magnolia Derm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={118} height={36} />
        </Link>
        <span className="muted" style={{ fontSize: 13, marginLeft: "auto" }}>{userName}</span>
      </div>

      {open && <div className="pnl-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />}

      <aside className={`pnl-side${collapsed ? " is-collapsed" : ""}${open ? " is-open" : ""}`} aria-label="Menú del panel">
        <div className="pnl-side-head">
          <Link className="pnl-brand" href="/panel" onClick={() => setOpen(false)} aria-label="Panel Magnolia Derm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/wordmark-dark.svg" alt="Magnolia Derm" width={130} height={40} />
          </Link>
          <button
            type="button"
            className="pnl-collapse"
            onClick={() => setCollapsed(c => !c)}
            aria-label={collapsed ? "Expandir menú" : "Contraer menú"}
            title={collapsed ? "Expandir menú" : "Contraer menú"}
          >
            {collapsed ? "›" : "‹"}
          </button>
        </div>

        <nav className="pnl-side-nav">
          <div className="pnl-side-group">MENÚ PRINCIPAL</div>
          {main.map(item => (
            <Link
              key={item.href}
              href={item.href}
              className="pnl-side-link"
              aria-current={active(item) ? "page" : undefined}
              onClick={() => setOpen(false)}
              title={collapsed ? item.label : undefined}
            >
              <NavIcon name={item.icon} />
              <span>{item.label}</span>
            </Link>
          ))}
        </nav>

        <div className="pnl-side-foot">
          <div className="pnl-user">
            <span className="pnl-avatar" aria-hidden="true">{initials(userName)}</span>
            <div className="pnl-user-info">
              <b>{userName}</b>
              <span>Magnolia Derm · {role === "pro" ? "Profesional" : "Recepción"}</span>
              <div className="pnl-user-links">
                <Link href="/" target="_blank">Ver sitio</Link>
                <span>·</span>
                <form action={logout} style={{ display: "inline" }}>
                  <button type="submit" className="pnl-logout">Cerrar sesión</button>
                </form>
              </div>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
