import "server-only";

// Envío de correos con Resend (https://resend.com), por su API REST, sin librerías extra.
// Necesita RESEND_API_KEY y EMAIL_FROM (por ejemplo: "ALBAR <reservas@tudominio.cl>", con el dominio verificado en Resend).

export const emailReady = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

type Mail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: string | Buffer | Uint8Array; contentType?: string }[];
  idempotencyKey?: string;
};

export async function sendEmail(m: Mail): Promise<{ id: string }> {
  const replyTo = process.env.EMAIL_REPLY_TO || process.env.NEXT_PUBLIC_EMAIL;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
      ...(m.idempotencyKey ? { "Idempotency-Key": m.idempotencyKey } : {}),
    },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [m.to],
      subject: m.subject,
      html: m.html,
      text: m.text,
      ...(replyTo ? { reply_to: replyTo } : {}),
      attachments: m.attachments?.map(a => ({
        filename: a.filename,
        content: (typeof a.content === "string" ? Buffer.from(a.content) : Buffer.from(a.content)).toString("base64"),
        ...(a.contentType ? { content_type: a.contentType } : {}),
      })),
    }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Resend respondió ${res.status}: ${await res.text()}`);
  const data = (await res.json().catch(() => ({}))) as { id?: string };
  return { id: String(data.id || "") };
}
