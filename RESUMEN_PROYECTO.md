# ALBAR · Resumen del proyecto (al 29-11-2026)

Documento para retomar el trabajo con otra persona o asistente (por ejemplo Gemini). Explica qué es, cómo está hecho, qué hay y qué falta. **No contiene claves**: esas viven solo en Railway y en `.env.local`.

---

## 1. Qué es

Web y sistema interno de **ALBAR Clínica Dental y Estética** (7 Norte 645, of. 906, Viña del Mar).
- **Dueño:** Dr. Adolfo Montenegro. **Profesionales:** Dra. Makarena (“Maka”) Berenguela, Dr. Yerko Herrera, Dr. Adolfo Montenegro. Comparten **un sillón**.
- **Web pública:** catálogo de tratamientos (estéticos y dentales), reserva online con abono, arriendo del sillón, agendamiento rápido para pacientes en tratamiento, web propia de la Dra. Berenguela.
- **Panel interno** (`/panel`): agenda, pacientes y ficha clínica, presupuestos, planes, ventas, inventario, plantillas, etc.

## 2. Dónde vive

- **Código:** GitHub `adolfomontenegrot-cyber/albar-web`, rama `main`.
- **Publicado en:** Railway, se publica solo al hacer push a `main` (~1–2 min). URL: https://albar-web-production.up.railway.app
- **Panel:** https://albar-web-production.up.railway.app/panel
- **Base de datos:** SQLite en el volumen de Railway (`DATABASE_FILE=/data/albar.db`). Fotos subidas y fotos clínicas en `/data/uploads` (las clínicas en `/data/uploads/clinico`, privadas).
- **Copia local:** `/Users/adolfomontenegro/Documents/albar-web` (base local en `data/albar.db`).

## 3. Tecnología

- Next.js 15 (App Router, server actions), React 19, TypeScript. Sin librerías de UI: CSS propio en `app/globals.css`.
- Base de datos: `node:sqlite` (incluido en Node ≥ 22.13). Todo el acceso pasa por `lib/db.ts`, `lib/records.ts`, `lib/inventory.ts`, `lib/templates-store.ts`. Las tablas y columnas nuevas se crean solas al arrancar (migraciones en código).
- Pagos: Mercado Pago Checkout Pro (API de **Preferences**; Mercado Pago avisa que la descontinuará: migrar a **Orders** cuando corresponda).
- Google Calendar con cuenta de servicio (JWT propio, sin SDK): calendarios **“Sillón ALBAR”** y **“Turnos ALBAR”** (cuenta Google “Clínica Albar”).
- Correo: Resend (si está configurado). Avisos push: web-push con VAPID (app instalable/PWA).
- Marca: salvia `#A5C193`, verde `#375A3B`, crema `#E8E2D8`; tipografías Italiana (títulos) y Fahkwang (texto). Manual: `Albar_manual.pdf`.

### Comandos
```
npm install
npm run dev            # http://localhost:3000
npx tsc --noEmit       # revisar tipos
npx next build         # compilación de producción
```

### Variables de entorno (nombres; los valores están en Railway)
`BASE_URL, ADMIN_PASSWORD, SESSION_SECRET, DATABASE_FILE, MP_ACCESS_TOKEN, MP_WEBHOOK_SECRET, NEXT_PUBLIC_WHATSAPP_LABEL, NEXT_PUBLIC_EMAIL, NEXT_PUBLIC_ADDRESS, NEXT_PUBLIC_LEGAL_NAME, NEXT_PUBLIC_RUT, RESEND_API_KEY, EMAIL_FROM, EMAIL_REPLY_TO, NEXT_PUBLIC_META_PIXEL_ID, META_CAPI_TOKEN, GOOGLE_SERVICE_ACCOUNT_EMAIL, GOOGLE_PRIVATE_KEY, GOOGLE_CHAIR_CALENDAR_ID, GOOGLE_SHIFTS_CALENDAR_ID, RENTAL_NOTIFY_EMAIL, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET`
(`SIMULATED_PAYMENTS` ya se quitó en producción: los pagos son reales).

---

## 4. Web pública (qué hay)

| Ruta | Qué es |
|---|---|
| `/` | Portada: barra con dirección (y WhatsApp cuando se cargue el número), menú (Armonización orofacial, Tratamientos, Equipo, Contacto), titular “Armonización orofacial” + botones, carrusel de fotos con botón **Ampliar** (fotos verticales completas con fondo difuminado), accesos rápidos (Agenda tu evaluación, WhatsApp, **Ya estoy en tratamiento**, Ubicación), carruseles de tratamientos estéticos y dentales, equipo, franja de **seguros complementarios** (BCI Seguros, BICE Vida, Vida Security, Sura, Zurich; reembolso con Gerty), ubicación con mapa (se carga al tocar), Waze/Google Maps, horarios por profesional. Pie: Privacidad, Cookies, **Arriendo de sillón**, **Acceso equipo**. |
| `/reservar/[tratamiento]` | Reserva online: día, hora, datos y pago del abono ($20.000) con Mercado Pago. Pide el **RUT primero**: si el paciente ya existe lo saluda por su nombre y solo pide los datos que faltan en su ficha (muestra teléfono/correo enmascarados, nunca completos). |
| `/mi-hora` y `/mi-hora/[token]` | **Agendamiento rápido** para pacientes en tratamiento: entran con link personal o solo con su RUT (con freno anti-intentos: 5 fallos cada 15 min y 20 consultas al día por IP). Próxima sesión de un plan activo: confirmada **sin abono**; repetir un tratamiento del último año: **con abono**. |
| `/arriendo` | Arriendo del sillón para dentistas externos ($13.000/hora), con **calendario semanal de disponibilidad**. |
| `/presupuesto/[token]` | Presupuesto que recibe el paciente; puede aceptarlo e imprimirlo. |
| `/firmar/[token]` | Anamnesis o consentimiento para llenar y firmar desde la casa. |
| `/dra-berenguela` | Web propia de la Maka (dominio propio pendiente). |

## 5. Panel interno (`/panel`)

**Acceso:** clave general = **Recepción** (ve todo menos notas clínicas). Cada profesional puede tener **su propia clave** (Panel → Profesionales) y entra con su nombre.

**Recepción ve:** Agenda, Pacientes, Presupuestos, Planes, Ventas, Recuperar, Inventario, Profesionales, Tratamientos y precios, Horario y abono, Avisos a la app.
**Un profesional ve solo:** Mi agenda (sus citas), Pacientes y fichas, sus Presupuestos, Plantillas, Mi cuenta.

Funciones principales:
- **Agenda:** citas por día/semana, agregar reservas, **Realizar atención** (marca atendida, descuenta sesión de plan, abre ficha para evolución y cobro), **bloquear horario** de un profesional o **todo el sillón** (el bloqueo del sillón se crea también en “Sillón ALBAR” de Google y se sincroniza en ambos sentidos), reemplazos.
- **Pacientes y ficha:** datos (RUT, género, comuna, previsión, contacto de emergencia), notas rápidas, próximas citas, **Repetir cita**, cobros, presupuestos, planes, botón **Link de agendamiento rápido** (WhatsApp), **Ficha en PDF**.
- **Ficha clínica** (solo profesionales con su clave; no se edita ni se borra, todo queda en registro de accesos): fichas con plantilla (anamnesis, evaluación facial, plan de tratamiento con zonas del rostro y producto/lote, registro de evolución, evaluación capilar, receta/indicaciones), **consentimientos** firmados con el dedo (con autorización de fotos clínica/publicitaria), anamnesis y consentimiento **a distancia**, **fotos** antes/después privadas, **alertas** en rojo (alergias, anticoagulantes, embarazo…), notas.
- **Presupuestos**, **Planes de sesiones**, **Ventas** y margen del mes, **Recuperar** (controles sin hora y pacientes que no vuelven), recordatorio de control.
- **Inventario:** productos, lotes con vencimiento, descuento automático al anotar el lote en la ficha, búsqueda por lote (trazabilidad), recetas de insumos, costo y margen.
- **Plantillas** editables (fichas, consentimientos, indicaciones); cada ficha guarda la copia de la plantilla con que se hizo.
- **Carga de pacientes** desde CSV (Excel → Guardar como CSV).

## 6. Mapa del código (lo importante)

- `app/page.tsx` portada · `components/SiteChrome.tsx` encabezado y pie · `app/globals.css` estilos.
- `app/panel/(staff)/…` páginas del panel · `app/panel/actions.ts`, `records-actions.ts`, `clinical-actions.ts`, `inventory-actions.ts`, `template-actions.ts` acciones del servidor.
- `lib/db.ts` tablas base (tratamientos, reservas, profesionales, ajustes, bloqueos `time_blocks`) · `lib/records.ts` pacientes, pagos, presupuestos, planes, fichas, consentimientos, fotos, agendamiento rápido · `lib/auth.ts` sesiones y permisos (`requireStaff`, `requireAdmin`, `requireClinician`) · `lib/slots.ts` horas disponibles · `lib/agenda.ts` Google Calendar (lectura, bloqueos de sillón) · `lib/payments.ts` Mercado Pago · `lib/clinical-templates.ts` plantillas de fábrica.
- `README.md` tiene más detalle de cada parte.

**Reglas al programar:** todo en español chileno simple para el usuario; probar en local con una **copia** de la base (`DATABASE_FILE=/ruta/copia.db`); compilar antes de subir; nunca poner claves en el código ni en el chat.

---

## 7. Pendientes

### Siguiente paso pedido por Adolfo
- (Hecho) Agendamiento rápido solo con RUT.

### Por verificar
- Bloqueo de “Todo el sillón” desde el panel: confirmar que aparece en “Sillón ALBAR” de Google y que al quitarlo se borra.
- **Pago de prueba de Mercado Pago** (arriendo 1 h, $13.000): confirmar en Agenda, devolver la plata en Mercado Pago y cancelar esa hora.

### Railway / configuración
- Tareas programadas: diaria `GET /api/cron/reminders` y cada 10 min `GET /api/cron/sync`, ambas con `Authorization: Bearer CRON_SECRET`.
- Respaldos del volumen (fichas, fotos, firmas).
- Dominio propio y actualizar `BASE_URL`. Dominio de la Maka (`doctoraberenguela.cl`, ya contemplado en `middleware.ts`).
- Correo (Resend) si no está. Número de WhatsApp de la clínica (`NEXT_PUBLIC_WHATSAPP_LABEL`).
- Avisos push al iPhone no llegaban (en pausa).

### Datos que carga la clínica
- Claves de cada profesional; calendarios personales para ausencias; fotos de Yerko y Adolfo (aparecen solas en la portada); productos y lotes del inventario; pacientes desde CSV; la Maka revisa textos de consentimientos e indicaciones; feriados.

### A futuro
- **Integración con la API de Dentalink** ($160.000 + IVA): horas de la web desde la agenda de Dentalink, citas creadas allá, bloqueos en `/horariosbloqueados`, pacientes y evoluciones en Dentalink; abonos siguen en ALBAR. Probar primero con un profesional. **No** hacerlo “a la mala” (automatizar la cuenta sin la API): va contra las condiciones de Dentalink y pone en riesgo las fichas.
- Sellos de confianza (SEREMI, Superintendencia, etc.) solo si se confirman.

### Reglas que siempre aplican
- Claves de pago, de Google y tokens: solo en Railway / `.env.local`, nunca en el chat ni en el código.
- No publicar fotos de pacientes sin autorización escrita (las de “Calidad de piel” y “Rejuran” están autorizadas).
- Railway con **1 réplica** (SQLite).
- Los textos de consentimientos e indicaciones son borradores: los revisa la profesional.
