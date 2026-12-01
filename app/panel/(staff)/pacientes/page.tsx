import { requireStaff } from "@/lib/auth";
import Link from "next/link";
import { PatientForm } from "@/components/PanelRecords";
import { linkPendingBookings, searchPatients } from "@/lib/records";

export default async function PacientesPage({ searchParams }: { searchParams: Promise<{ q?: string; tel?: string; correo?: string; nuevo?: string; g?: string }> }) {
  const user = await requireStaff();
  const sp = await searchParams;
  await linkPendingBookings();
  const gender = ["Femenino", "Masculino"].includes(sp.g || "") ? sp.g! : "";
  const { total, list } = await searchPatients({ text: sp.q, phone: sp.tel, email: sp.correo, gender });
  const filtered = !!(sp.q || sp.tel || sp.correo || gender);
  return (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h1 style={{ marginBottom: 14 }}>Pacientes</h1>
        <span style={{ display: "flex", gap: 8 }}>{user.kind === "admin" && <Link className="btn btn-ghost btn-sm" href="/panel/pacientes/importar">Cargar desde Excel</Link>}<a className="btn btn-primary btn-sm" href="?nuevo=1#nuevo">Nuevo paciente</a></span>
      </div>
      <form method="get" className="search-row">
        <input className="input" name="q" defaultValue={sp.q} placeholder="Nombre, apellido, n° de ficha o RUT" aria-label="Buscar" />
        <input className="input" name="tel" defaultValue={sp.tel} placeholder="Teléfono" aria-label="Teléfono" />
        <input className="input" name="correo" defaultValue={sp.correo} placeholder="Correo" aria-label="Correo" />
        {gender && <input type="hidden" name="g" value={gender} />}
        <button className="btn btn-primary">Buscar</button>
      </form>
      <nav className="tabs" style={{ marginTop: 10, marginBottom: 0 }} aria-label="Género">
        {[["", "Todas"], ["Femenino", "Femenino"], ["Masculino", "Masculino"]].map(([g, l]) => (
          <Link key={l} className="chip" aria-pressed={gender === g} href={`?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(g ? { g } : {}) })}`}>{l}</Link>
        ))}
      </nav>
      <p className="muted" style={{ fontStyle: "italic", margin: "8px 0" }}>
        {filtered ? `${total} encontrados` : `Número de pacientes: ${total}`}{list.length < total ? ` (se muestran ${list.length}; busca para encontrar al resto)` : ""}
        {filtered && <> · <Link href="/panel/pacientes">Ver todos</Link></>}
      </p>
      <div className="tbl-wrap">
        <table className="tbl" style={{ minWidth: 680 }}>
          <thead><tr><th>N°</th><th>N° ficha</th><th>Nombre</th><th>Apellidos</th><th>RUT</th><th>Teléfono</th><th style={{ textAlign: "right" }}>Opciones</th></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={7} className="muted" style={{ textAlign: "center", padding: 24 }}>{filtered ? "No hay pacientes con esa búsqueda." : "Aún no hay pacientes. Se crean solos con cada reserva confirmada, o con “Nuevo paciente”."}</td></tr>}
            {list.map((p, idx) => (
              <tr key={p.id}>
                <td className="muted">{idx + 1}</td>
                <td>{p.ficha}</td>
                <td className="name">{p.firstName}</td>
                <td>{[p.lastName1, p.lastName2].filter(Boolean).join(" ")}</td>
                <td>{p.rut || "—"}</td>
                <td>{p.phone || "—"}</td>
                <td style={{ whiteSpace: "nowrap", textAlign: "right" }}>
                  <Link className="btn btn-ghost btn-sm" href={`/panel/pacientes/${p.id}`}>Ficha</Link>{" "}
                  <Link className="btn btn-primary btn-sm" href={`/panel/pacientes/${p.id}?tab=pagar`}>Pagar</Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sp.nuevo && (
        <section className="panel-box" id="nuevo" style={{ marginTop: 24, maxWidth: 720 }}>
          <h2>Nuevo paciente</h2>
          <PatientForm />
        </section>
      )}
    </>
  );
}
