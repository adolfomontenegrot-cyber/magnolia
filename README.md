# Magnolia Derm · Web de Reservas y Gestión Clínica

Sitio web de **Magnolia Derm · Centro de Estética & Bienestar** (Medio Oriente 1050, oficina 601, Viña del Mar). El paciente elige un tratamiento (cosmetología clínica, armonización orofacial o procedimientos en pabellón), escoge día y hora y paga un abono online. El equipo administra agendas, fichas clínicas, presupuestos y consentimientos desde el panel interno.

## Partes

| Ruta | Para qué sirve |
|---|---|
| `/` | Portada y catálogo de tratamientos |
| `/reservar/[tratamiento]` | Elegir día y hora, completar datos y pagar el abono |
| `/reservar/resultado` | Confirmación después del pago |
| `/panel` | Agenda del día y de la semana, cambio de estado de las reservas y reservas manuales |
| `/panel/tratamientos` | Precios, duración, etiquetas y visibilidad de cada tratamiento |
| `/panel/horario` | Días y horas de atención, abono, intervalo entre horas y feriados |

## Correr en local

```bash
npm install
cp .env.example .env.local   # completa los valores
npm run dev
```

Abre http://localhost:3000. Sin `MP_ACCESS_TOKEN` los pagos son simulados, así se puede probar todo el flujo sin cobrar.

## Conectar Mercado Pago

1. Entra a https://www.mercadopago.cl/developers/panel y crea una aplicación (Checkout Pro).
2. Copia el **Access Token** (primero el de prueba, después el de producción) en `MP_ACCESS_TOKEN`.
3. Cuando el sitio esté publicado con su dominio, pon ese dominio en `BASE_URL` y configura en Mercado Pago las notificaciones (Webhooks, evento "Pagos") apuntando a `https://TU-DOMINIO/api/mp/webhook`. Copia la clave secreta en `MP_WEBHOOK_SECRET`.

## Cómo funciona una reserva

1. Al pagar, la hora queda guardada por 15 minutos (configurable) para que nadie más la tome.
2. Si Mercado Pago aprueba el pago, la reserva pasa a **Confirmada**.
3. Si el pago no se completa a tiempo, la hora se libera y en el panel aparece como **Pago no completado**.
4. Si un pago llega tarde y la hora ya la tomó otra persona, el panel lo marca como **Pago sin hora** para que el equipo reagende o devuelva el abono.

## Correo de confirmación y calendario

Cuando el pago del abono se aprueba, el paciente recibe un correo con el día, la hora, el profesional, la dirección (con enlace al mapa) y el archivo `.ics` para agregarla al calendario. La página de reserva confirmada también tiene los botones "iPhone / Outlook" y "Google Calendar".

1. Crea una cuenta en https://resend.com y verifica el dominio desde el que saldrán los correos (Domains → Add domain, y agrega los registros DNS que indica).
2. Crea una API key y ponla en `RESEND_API_KEY`.
3. Pon el remitente en `EMAIL_FROM`, por ejemplo `ALBAR <reservas@tudominio.cl>`. Las respuestas del paciente llegan a `EMAIL_REPLY_TO` (o a `NEXT_PUBLIC_EMAIL`).

Sin estas variables las reservas funcionan igual, solo que no sale el correo.

## Pixel de Meta y API de Conversiones

Solo con permiso de la persona (aviso de cookies). Se registran estos eventos, desde el navegador (Pixel) y desde el servidor (API de Conversiones), con el mismo id para que Meta no los cuente dos veces. Las páginas con el enlace privado de una reserva (confirmación, pago, reemplazos) no se informan desde el navegador, para que Meta no reciba esos enlaces: la compra se envía solo desde el servidor, así que para medirla hace falta `META_CAPI_TOKEN`.

| Evento | Cuándo |
|---|---|
| `PageView` | Cada página del sitio (no el panel) |
| `ViewContent` | Al abrir la página de reserva de un tratamiento |
| `InitiateCheckout` | Al enviar los datos y pasar al pago |
| `Purchase` | Al confirmarse el pago del abono (valor = abono, en CLP). Solo desde el servidor |

Configuración: en el Administrador de eventos de Meta copia el ID del Pixel en `NEXT_PUBLIC_META_PIXEL_ID`; en Configuración → API de Conversiones genera un token y ponlo en `META_CAPI_TOKEN`. Para revisar que llegan, usa "Probar eventos" y pon su código en `META_TEST_EVENT_CODE` (quítalo después).

Para el público "empezó a reservar y no pagó": en Meta crea un público personalizado con quienes hicieron `InitiateCheckout` en los últimos 7 días, excluyendo a quienes hicieron `Purchase`.

## Google Calendar: el sillón, ausencias y reemplazos

Regla única: **todo lo que ocupa el sillón se anota en el calendario "Sillón ALBAR"**, y cada profesional anota sus ausencias en su propio Google Calendar.

- Cada reserva confirmada (web, panel o arriendo) se anota sola en "Sillón ALBAR"; si se cancela, se borra; si cambia de profesional, se actualiza.
- Lo que alguien anote a mano en "Sillón ALBAR" (por ejemplo, un arriendo coordinado por WhatsApp) bloquea esas horas en la web para todos.
- Lo que un profesional anote como ocupado en su calendario lo bloquea solo a él. Si tenía paciente a esa hora, la web le pregunta a quienes pueden cubrir (hacen ese tratamiento, están libres) por correo y notificación: "¿Puedes atender a esta paciente? Sí / No". El primero que dice sí se queda con la paciente, a ella le llega un correo con el cambio y el evento se actualiza. Si nadie puede, el equipo recibe un aviso para contactarla. Todo esto se ve también en el panel, donde se puede asignar con un toque.

### Turnos en "Turnos ALBAR"

Los turnos de quienes tengan marcada la casilla en Panel → Profesionales (al inicio, la Maka y Adolfo) se leen del calendario **Turnos ALBAR**, no del horario semanal:

- Cada turno es un evento cuyo título dice de quién es: "Maka", "Adolfo" (sirve el nombre o el apellido). Lo normal es que se repita cada semana.
- **Para cambiar una semana, se arrastra el evento** y Google pregunta "¿Solo este evento o todos?". Lo que se mueve se refleja en la web en un minuto.
- La web ofrece horas solo dentro de los turnos. Yerko (que cubre horas libres) no atiende durante el turno de otro, y los turnos protegidos no se arriendan.
- Si al mover un turno queda un paciente agendado afuera, se pide reemplazo igual que con una ausencia (las reservas hechas desde el panel no se revisan).
- Los eventos de día completo se ignoran. Si Google no responde, se usa la última copia; si nunca se pudo leer, el horario semanal del panel.

Configuración: crea el calendario **Turnos ALBAR** con la cuenta de la clínica, compártelo con el correo de la cuenta de servicio (basta **Ver todos los detalles del evento**) y pon su ID en `GOOGLE_SHIFTS_CALENDAR_ID`.

Configuración (una vez, desde el computador):
1. En https://console.cloud.google.com crea un proyecto, activa **Google Calendar API** y crea una **cuenta de servicio** (IAM → Cuentas de servicio → Crear). En "Claves" agrega una clave JSON y descárgala.
2. En Railway pon `GOOGLE_SERVICE_ACCOUNT_EMAIL` (el `client_email` del JSON) y `GOOGLE_PRIVATE_KEY` (el `private_key`, tal cual).
3. Con la cuenta de Google de la clínica crea el calendario **Sillón ALBAR**. En su configuración → "Compartir con personas", agrega el correo de la cuenta de servicio con permiso **Hacer cambios en eventos**. Copia el "ID del calendario" en `GOOGLE_CHAIR_CALENDAR_ID`. Compártelo también con el equipo y con quien administra los arriendos.
4. Cada profesional comparte su calendario con el correo de la cuenta de servicio (basta **Ver solo libre/ocupado**). En Panel → Profesionales se pone su correo, su calendario y se activan los avisos de reemplazo en su teléfono.
5. Para que se revise aunque nadie entre a la web, programa cada 10 minutos: `curl -H "Authorization: Bearer $CRON_SECRET" https://TU-DOMINIO/api/cron/sync`

## Pacientes, ventas, presupuestos y planes

- **Pacientes** (Panel → Pacientes): cada reserva confirmada crea o completa la ficha del paciente. Se reconoce por RUT, o por teléfono o correo más el mismo primer nombre (una mamá y su hija pueden compartir teléfono). La ficha tiene citas, pagos, planes, presupuestos y notas clínicas.
- **Cobrar**: en la ficha se anota cada pago (efectivo, débito, crédito, transferencia) con su profesional. Los abonos pagados en la web entran solos como "Mercado Pago (web)"; los simulados no. El n° de comprobante es interno y no reemplaza la boleta del SII. Solo recepción puede anular un pago, y el pago anulado sigue visible tachado.
- **Ventas**: el total del mes por medio de pago y por profesional. Cada profesional que entra con su clave ve solo sus ventas.
- **Presupuestos**: se arman con la lista de precios, se guardan y se envían por WhatsApp o por correo. El paciente los ve en `/presupuesto/<enlace>`, los puede imprimir o guardar como PDF y aceptar.
- **Planes**: packs de varias sesiones con fecha de término; cada sesión se descuenta desde la ficha o desde Panel → Planes.

### Claves y notas clínicas
- La clave general (`ADMIN_PASSWORD`) es para recepción: ve todo menos las notas clínicas.
- Cada profesional puede tener su propia clave (Panel → Profesionales → "Su clave del panel"). Con ella entra con su nombre y puede leer y escribir notas clínicas. La clave la pone recepción o la misma persona, y se guarda cifrada.
- Las notas no se pueden editar ni borrar: una corrección es una nota nueva (ley 20.584). Cada vez que alguien abre o escribe notas queda registrado, y recepción ve ese registro en la ficha.
- La ficha clínica tiene cuatro partes: **Fichas** con plantilla (anamnesis, evaluación facial, plan de tratamiento con zonas del rostro y producto/lote, registro de evolución), **Consentimientos** firmados con el dedo (con autorización de fotos para uso clínico y para publicar), **Fotos** y **Notas**. Las plantillas y los textos de consentimiento están en `lib/clinical-templates.ts`; los consentimientos son un borrador que la profesional debe revisar.
- Lo marcado en la anamnesis como alergias, anticoagulantes, embarazo, etc. aparece en rojo arriba de la ficha.
- Las fotos se achican en el teléfono antes de subir (eso les quita la ubicación GPS), se guardan en `uploads/clinico` del disco y solo se entregan a un profesional con su clave (`/api/fotos-clinicas/<id>`). Una foto quitada se oculta pero el archivo se conserva.
- **Plantillas** (Panel → Plantillas, solo profesionales con su clave): se pueden cambiar las preguntas de las fichas, los textos de consentimiento y las indicaciones, o crear nuevas. Cada ficha guarda una copia de la plantilla con que se hizo, y cada consentimiento el texto que se firmó, así que editar no cambia lo ya hecho. "Restaurar original" vuelve a la versión de fábrica.
- Las fichas viven en la misma base de datos (`/data/albar.db` en Railway). Hay que respaldarla: Railway → el volumen → Backups.

## Arriendo del sillón

Los dentistas externos arriendan desde **/arriendo** (enlace privado: no aparece en la web ni en Google). Eligen día, hora y cuántas horas, pagan todo con Mercado Pago y queda anotado en "Sillón ALBAR". Si no pagan en el plazo, el horario se libera solo.

- Se ofrece el horario del sillón (por defecto 8:00–22:00) menos lo ocupado.
- Los turnos marcados como **protegidos** (Panel → Profesionales; al inicio, la Maka y el miércoles de Adolfo) son solo para sus pacientes y no se arriendan. Las demás horas libres las toma quien llegue primero, paciente o arriendo. Opcionalmente, los turnos protegidos que sigan vacíos se pueden abrir X horas antes (Panel → Horario; 0 = nunca).
- Precio por hora, mínimo de horas, plazo de liberación y horario se cambian en Panel → Horario. Con precio 0 el arriendo online queda apagado.
- Quien administra los arriendos recibe un correo por cada arriendo pagado (`RENTAL_NOTIFY_EMAIL`).

## Datos

Los datos se guardan en `data/albar.db` (SQLite integrado en Node 22+). Todo el acceso a datos está en `lib/db.ts`. Para publicar en un servicio sin disco permanente, como Vercel, hay que cambiar ese archivo a Postgres (por ejemplo, Supabase). En un servidor con disco (Railway, Render con disco o un VPS) funciona tal cual.

## App instalable y notificaciones

- La web se puede instalar como app (PWA). A los visitantes les aparece un aviso para instalarla: en Android y computador con un botón, y en iPhone con las instrucciones de "Compartir → Agregar a inicio".
- Después de reservar, el paciente puede activar el **recordatorio de su hora**, que le llega el día antes. En iPhone solo funciona con la app instalada (iOS 16.4 o superior).
- En **Panel → Avisos a la app** el equipo puede mandar novedades o promociones a quienes las aceptaron.
- Los recordatorios salen solos si el hosting llama una vez al día (por ejemplo a las 18:00) a:
  `curl -H "Authorization: Bearer $CRON_SECRET" https://TU-DOMINIO/api/cron/reminders`
- Las notificaciones necesitan HTTPS (funcionan en `localhost` y en el dominio publicado). Los íconos se generan con `swift scripts/make-icons.swift`.
