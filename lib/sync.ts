import "server-only";
import { refreshCalendars } from "./agenda";
import { checkReplacements } from "./replacements";

/** Trae los calendarios de Google y revisa si hay reemplazos que pedir. Es barato: no hace nada si se hizo hace menos de un minuto. */
export async function syncCalendars(force = false): Promise<void> {
  try {
    await refreshCalendars(force);
    await checkReplacements();
  } catch (e) {
    console.error("Sincronización de calendarios", (e as Error).message);
  }
}
