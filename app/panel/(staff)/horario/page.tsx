import { requireAdmin } from "@/lib/auth";
import SettingsForm from "@/components/PanelSettings";
import { getSettings } from "@/lib/db";

export default async function HorarioPage() {
  await requireAdmin();
  return (
    <>
      <h1 style={{ marginBottom: 6 }}>Horario y abono</h1>
      <p className="muted" style={{ marginTop: 0 }}>Define cuándo pueden reservar los pacientes y cuánto pagan al agendar.</p>
      <SettingsForm settings={await getSettings()} />
    </>
  );
}
