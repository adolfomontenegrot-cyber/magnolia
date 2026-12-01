import { baseUrl } from "../clinic";

// Correos simples para el equipo y avisos de cambio al paciente, con el mismo estilo del correo de confirmación.

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const C = { bg: "#FAF6F4", card: "#FFFFFF", ink: "#4A3533", muted: "#6B5350", line: "#E6DBD7", accent: "#8E5D58" };

/** Arma un correo corto: saludo, párrafos y botones. Los textos se escapan aquí. */
export function simpleEmail(opts: { greeting: string; paragraphs: string[]; buttons?: { label: string; href: string; primary?: boolean }[]; footnote?: string }) {
  const btn = (b: { label: string; href: string; primary?: boolean }) =>
    `<table role="presentation" cellpadding="0" cellspacing="0" style="display:inline-table;margin:4px 6px 4px 0"><tr><td style="border-radius:4px;${
      b.primary ? `background:${C.accent};` : `border:1px solid ${C.line};background:${C.card};`
    }"><a href="${esc(b.href)}" target="_blank" rel="noopener" style="display:inline-block;padding:12px 20px;text-decoration:none;font-weight:600;font-size:14px;${
      b.primary ? "color:#ffffff;" : `color:${C.ink};`
    }">${esc(b.label)}</a></td></tr></table>`;
  const fallbackLinks = (opts.buttons || [])
    .map(b => `<p style="margin:8px 0 0;font-size:12px;color:${C.muted};word-break:break-all">Si el botón no abre, usa este enlace:<br><a href="${esc(b.href)}" style="color:${C.accent}">${esc(b.href)}</a></p>`)
    .join("");
  const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>
<body style="margin:0;background:${C.bg};font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:${C.ink}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${C.card};border:1px solid ${C.line};border-radius:6px">
<tr><td style="padding:28px">
  <img src="${baseUrl()}/brand/wordmark-dark.png" alt="Magnolia Derm" width="145" style="display:block;margin-bottom:20px">
  <p style="font-size:18px;margin:0 0 12px">${esc(opts.greeting)}</p>
  ${opts.paragraphs.map(p => `<p style="margin:0 0 12px;font-size:15px;line-height:1.5">${esc(p)}</p>`).join("")}
  ${opts.buttons?.length ? `<div style="margin-top:16px">${opts.buttons.map(btn).join("")}</div>${fallbackLinks}` : ""}
  ${opts.footnote ? `<p style="margin:20px 0 0;font-size:12px;color:${C.muted}">${esc(opts.footnote)}</p>` : ""}
</td></tr></table></td></tr></table></body></html>`;
  const text = [opts.greeting, "", ...opts.paragraphs, "", ...(opts.buttons || []).map(b => `${b.label}: ${b.href}`), opts.footnote ? `\n${opts.footnote}` : ""].join("\n");
  return { html, text };
}
