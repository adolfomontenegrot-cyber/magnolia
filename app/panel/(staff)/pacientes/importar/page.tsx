import Link from "next/link";
import PatientImport from "@/components/PatientImport";
import { requireAdmin } from "@/lib/auth";

export default async function ImportarPage() {
  await requireAdmin();
  return (
    <>
      <p className="crumbs"><Link href="/panel/pacientes">Pacientes</Link> / Cargar pacientes</p>
      <h1 style={{ marginBottom: 6 }}>Cargar pacientes</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: "70ch" }}>
        Exporta la lista de pacientes de Dentalink, Skinderma, Reservo u otro sistema como Excel, y en Excel elige <b>Archivo → Guardar como → CSV</b>.
        Después súbela aquí. Se reconocen columnas como nombre, apellidos, RUT, teléfono, correo, fecha de nacimiento, género, dirección y comuna.
        Los pacientes que ya existen (mismo RUT, o mismo teléfono o correo con el mismo nombre) no se duplican.
      </p>
      <PatientImport />
    </>
  );
}
