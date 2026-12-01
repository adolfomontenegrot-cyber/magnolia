import type { Metadata } from "next";
import Link from "next/link";
import { CookieSettingsLink } from "@/components/CookieBanner";
import { SiteFooter, SiteHeader } from "@/components/SiteChrome";
import { CLINIC_ADDRESS, CLINIC_NAME } from "@/lib/clinic";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Política de privacidad · Magnolia Derm",
  description: "Cómo Magnolia Derm trata tus datos personales y qué cookies usa el sitio.",
};

const UPDATED = "1 de diciembre de 2026";

export default function Privacidad() {
  const legalName = process.env.NEXT_PUBLIC_LEGAL_NAME;
  const rut = process.env.NEXT_PUBLIC_RUT;
  const email = process.env.NEXT_PUBLIC_EMAIL || "el correo de contacto que aparece al pie de esta página";
  const whatsapp = process.env.NEXT_PUBLIC_WHATSAPP_LABEL;

  return (
    <>
      <SiteHeader compact />
      <main className="wrap">
        <article className="prose">
          <h1>Política de privacidad</h1>
          <p className="muted">Última actualización: {UPDATED}</p>
          <p>
            En Magnolia Derm cuidamos tus datos personales. Aquí te contamos qué datos recogemos en este sitio y en la app, para qué los usamos,
            con quién los compartimos y cómo puedes ejercer tus derechos, de acuerdo con la Ley N° 19.628 sobre protección de la vida
            privada, modificada por la Ley N° 21.719.
          </p>

          <h2>1. Quién es responsable de tus datos</h2>
          <p>
            {legalName || CLINIC_NAME}{rut ? `, RUT ${rut}` : ""}, con domicilio en {CLINIC_ADDRESS}. Para cualquier consulta sobre tus datos
            escríbenos a {email}{whatsapp ? ` o por ${whatsapp}` : ""}.
          </p>

          <h2>2. Qué datos recogemos</h2>
          <ul>
            <li><b>Al reservar una hora:</b> nombre, teléfono, correo, el comentario opcional que escribas, y el tratamiento, profesional, día y hora que elegiste.</li>
            <li><b>Al pagar el abono:</b> el pago lo procesa la pasarela configurada (Flow o Mercado Pago). Nosotros no vemos ni guardamos los datos de tu tarjeta; solo recibimos el número y el estado del pago.</li>
            <li><b>Si activas las notificaciones:</b> un identificador técnico de tu dispositivo para enviarte el recordatorio y, si lo pediste, novedades y promociones.</li>
            <li><b>Si aceptas las cookies de medición:</b> tu dirección IP, el tipo de navegador y las cookies de Meta descritas más abajo.</li>
          </ul>

          <h2>3. Para qué los usamos</h2>
          <div className="table-scroll">
            <table>
              <thead><tr><th>Finalidad</th><th>Base que lo permite</th></tr></thead>
              <tbody>
                <tr><td>Agendar tu hora, cobrar el abono, enviarte la confirmación con el archivo de calendario y avisarte el día antes.</td><td>Tu solicitud de reserva (ejecución del servicio que pediste).</td></tr>
                <tr><td>Contactarte si hay que cambiar o reprogramar tu hora, o resolver un problema con el pago.</td><td>Tu solicitud de reserva.</td></tr>
                <tr><td>Enviarte novedades y promociones por notificación.</td><td>Tu consentimiento, que das al marcar la casilla y puedes retirar cuando quieras.</td></tr>
                <tr><td>Medir el resultado de nuestros anuncios en Meta (Facebook e Instagram) y mostrar publicidad de Magnolia Derm a quienes visitaron el sitio.</td><td>Tu consentimiento en el aviso de cookies.</td></tr>
                <tr><td>Cumplir obligaciones contables, tributarias y legales.</td><td>Obligación legal.</td></tr>
              </tbody>
            </table>
          </div>

          <h2>4. Datos de salud</h2>
          <p>
            El comentario de la reserva puede incluir información de salud (por ejemplo, alergias). Es un dato sensible: lo usamos solo para
            preparar tu atención, lo ve únicamente el equipo del centro y nunca se comparte con Meta ni se usa para publicidad. Tu ficha
            clínica se rige por la Ley N° 20.584.
          </p>

          <h2>5. Con quién los compartimos</h2>
          <p>No vendemos tus datos. Solo los compartimos con proveedores que nos prestan un servicio y los tratan por encargo nuestro:</p>
          <ul>
            <li><b>Flow / Mercado Pago:</b> procesan el pago del abono.</li>
            <li><b>Resend:</b> envía el correo de confirmación.</li>
            <li><b>Railway:</b> aloja el sitio y la base de datos.</li>
            <li><b>Google (Calendar):</b> guarda la agenda interna de los box con tu nombre y la inicial de tu apellido, el tratamiento, el profesional y la hora. No incluye tu teléfono, correo ni comentarios.</li>
            <li><b>Apple, Google o Mozilla:</b> entregan las notificaciones a tu dispositivo, si las activaste.</li>
            <li>
              <b>Meta Platforms:</b> solo si aceptas las cookies de medición. Le enviamos los eventos del sitio (visitas, inicio de reserva,
              pago confirmado), el monto del abono y el código del tratamiento, junto con tu correo, teléfono y nombre cifrados
              (convertidos en un código irreversible antes de salir de nuestro servidor). Nunca le enviamos tus comentarios.
            </li>
          </ul>
          <p>
            Algunos de estos proveedores guardan los datos en servidores fuera de Chile, principalmente en Estados Unidos. Solo trabajamos con
            proveedores que aplican medidas de seguridad y confidencialidad adecuadas.
          </p>

          <h2>6. Cuánto tiempo los guardamos</h2>
          <p>
            Guardamos los datos de tus reservas mientras seas paciente del centro y, después, durante el tiempo que exijan nuestras
            obligaciones legales, contables y tributarias. Los datos que tratamos con tu consentimiento los dejamos de usar cuando lo retiras.
          </p>

          <h2>7. Tus derechos</h2>
          <p>
            Puedes pedir acceso a tus datos, corregirlos, eliminarlos, oponerte a su uso, pedir que los bloqueemos o que te los entreguemos en
            un formato que puedas llevar a otro proveedor (portabilidad). También puedes retirar tu consentimiento en cualquier momento, sin que
            eso afecte lo que hicimos antes. Escríbenos a {email} indicando tu nombre y lo que necesitas; te responderemos dentro de los plazos
            legales. Si no quedas conforme, puedes reclamar ante la Agencia de Protección de Datos Personales.
          </p>

          <h2 id="cookies">8. Cookies</h2>
          <p>Las cookies son pequeños archivos que el sitio guarda en tu navegador. Usamos estas:</p>
          <div className="table-scroll">
            <table className="wide">
              <thead><tr><th>Nombre</th><th>Para qué</th><th>Tipo</th><th>Duración</th></tr></thead>
              <tbody>
                <tr><td><code>magnolia_consent</code></td><td>Recordar tu elección en el aviso de cookies.</td><td>Necesaria</td><td>6 meses</td></tr>
                <tr><td><code>magnolia_panel</code></td><td>Mantener la sesión del equipo en el panel interno. No se usa con pacientes.</td><td>Necesaria</td><td>12 horas</td></tr>
                <tr><td><code>_fbp</code>, <code>_fbc</code></td><td>Pixel de Meta: medir los anuncios y mostrar publicidad de Magnolia Derm.</td><td>Medición y publicidad, solo si aceptas</td><td>Hasta 90 días</td></tr>
              </tbody>
            </table>
          </div>
          <p>
            Además, el sitio guarda en tu navegador si cerraste el aviso para instalar la app, y la app instalada guarda una copia de las
            páginas para cargar más rápido. Nada de eso se usa para identificarte.
          </p>
          <p>Puedes cambiar tu elección cuando quieras: <CookieSettingsLink /></p>

          <h2>9. Seguridad</h2>
          <p>
            El sitio funciona con conexión cifrada (HTTPS) y solo el equipo de la clínica, con contraseña, puede ver las reservas. Aun así,
            ningún sistema es infalible: si ocurriera un incidente que afecte tus datos, te avisaremos y lo informaremos a la autoridad
            cuando la ley lo exija.
          </p>

          <h2>10. Cambios a esta política</h2>
          <p>
            Si cambiamos esta política, publicaremos la nueva versión en esta página con su fecha. Si el cambio es importante, te lo
            avisaremos.
          </p>

          <p style={{ marginTop: 36 }}><Link href="/">Volver al inicio</Link></p>
        </article>
      </main>
      <SiteFooter />
    </>
  );
}
