import PanelNav, { PanelSectionTabs } from "@/components/PanelNav";
import { requireStaff } from "@/lib/auth";
import { paymentsLive } from "@/lib/payments";

export const dynamic = "force-dynamic";

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  const user = await requireStaff();
  return (
    <div className="pnl-shell">
      <PanelNav role={user.kind} userName={user.name} />
      <main className="pnl-main">
        <div className="pnl-inner">
          <div className="pnl-quickbar">
            <form action="/panel/pacientes" method="get" className="pnl-search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7" /><path d="M21 21l-4.3-4.3" />
              </svg>
              <input name="q" placeholder="Buscar paciente por nombre, RUT o n° ficha…" aria-label="Buscar paciente" />
            </form>
          </div>
          {user.kind === "admin" && !paymentsLive() && <div className="mock-banner">Los pagos online (Flow / Mercado Pago) aún no están conectados: los pagos de la web son simulados.</div>}
          <PanelSectionTabs role={user.kind} />
          {children}
        </div>
      </main>
    </div>
  );
}
