import { redirect } from "next/navigation";
import { NewProfessionalForm, ProfessionalForm } from "@/components/PanelProfessionals";
import { listProfessionals, listTreatments, treatmentIdsForProfessional } from "@/lib/db";
import { gcalReady, serviceAccountEmail } from "@/lib/gcal";
import { professionalHasPassword, requireStaff } from "@/lib/auth";

export default async function ProfesionalesPage() {
  const user = await requireStaff();
  if (user.kind === "pro") redirect("/panel/mi-cuenta");
  const [pros, allTreatments] = await Promise.all([listProfessionals(), listTreatments()]);
  const treatments = allTreatments.map(t => ({ id: t.id, name: t.name }));
  const proExtras = await Promise.all(
    pros.map(async p => ({
      p,
      selected: await treatmentIdsForProfessional(p.id),
      hasPassword: await professionalHasPassword(p.id),
    })),
  );
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Profesionales</h1>
      <p className="muted" style={{ marginTop: 0, maxWidth: "70ch" }}>
        Cada persona tiene sus días, horario y tratamientos. En la web, el paciente solo ve las horas en que alguien que hace ese tratamiento está libre.
      </p>
      <div style={{ display: "grid", gap: 20 }}>
        {proExtras.map(({ p, selected, hasPassword }) => (
          <ProfessionalForm key={p.id} pro={p} treatments={treatments} selected={selected} serviceEmail={gcalReady() ? serviceAccountEmail() : ""}
            hasPassword={hasPassword} canSetPassword />
        ))}
        <section className="panel-box">
          <h2>Agregar profesional</h2>
          <NewProfessionalForm />
        </section>
      </div>
    </>
  );
}
