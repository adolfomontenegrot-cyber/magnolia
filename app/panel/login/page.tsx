import LoginForm from "@/components/PanelLogin";
import { professionalHasPassword } from "@/lib/auth";
import { listProfessionals } from "@/lib/db";
import { googleOAuthReady } from "@/lib/google-oauth";

export const dynamic = "force-dynamic";

const OAUTH_ERRORS: Record<string, string> = {
  no_account: "Ese correo de Google no está asociado a ningún profesional activo. Pide a recepción que lo agregue en Profesionales.",
  cancelled: "Inicio de sesión con Google cancelado.",
  not_configured: "El acceso con Google aún no está configurado en el servidor.",
  oauth_failed: "No pudimos completar el inicio de sesión con Google. Inténtalo de nuevo.",
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ err?: string }> }) {
  const sp = await searchParams;
  const all = await listProfessionals();
  const pros: { id: string; name: string }[] = [];
  for (const p of all) {
    if (await professionalHasPassword(p.id)) pros.push({ id: p.id, name: p.name });
  }
  const initialError = (sp.err && OAUTH_ERRORS[sp.err]) || "";
  return <LoginForm pros={pros} googleReady={googleOAuthReady()} initialError={initialError} />;
}
