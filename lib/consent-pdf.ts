import "server-only";
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFImage, type PDFPage } from "pdf-lib";
import { CLINIC_ADDRESS, CLINIC_NAME } from "./clinic";

export type SignatureMethod = "FES_EMAIL_OTP_6" | "PRESENCIAL_TRAZO" | "REMOTO_TRAZO";

export type ConsentSnapshot = {
  schema: "magnolia-consent-fes-v1";
  document_code: string;
  clinic: {
    name: string;
    address: string;
  };
  template_id: string;
  template_name: string;
  procedure: string;
  body: string;
  photo_authorization: {
    clinical: boolean;
    marketing: boolean;
  };
  patient: {
    id: string;
    ficha: number;
    name: string;
    rut: string;
    email: string;
  };
  professional: {
    id: string;
    name: string;
    title: string;
    rut: string;
    rnpi: string;
  };
  signature: {
    method: SignatureMethod;
    signer_name: string;
    signer_rut: string;
    signer_email: string;
    signed_at_utc: string;
    signed_at_cl: string;
    signer_ip: string;
    signer_user_agent: string;
    otp_sent_at_utc: string;
    otp_verified_at_utc: string;
    otp_email_message_id: string;
  };
};

/** Formatea un ISO UTC en hora de Chile con segundos y desplazamiento explícito (ej: 01-12-2026 17:38:14 -03:00). */
export function formatChileTimestamp(isoUtc: string): string {
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return isoUtc;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Santiago",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZoneName: "shortOffset",
  }).formatToParts(d);
  const get = (t: string) => parts.find(p => p.type === t)?.value || "";
  const rawTz = get("timeZoneName"); // ej. "GMT-3" o "GMT-4"
  const m = rawTz.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  const offset = m ? `${m[1]}${m[2].padStart(2, "0")}:${(m[3] || "00").padStart(2, "0")}` : "-03:00";
  return `${get("day")}-${get("month")}-${get("year")} ${get("hour")}:${get("minute")}:${get("second")} ${offset}`;
}

/** Resume un User-Agent a dispositivo + sistema + navegador legible para auditoría. */
export function summarizeUserAgent(ua: string): string {
  const raw = (ua || "").trim();
  if (!raw) return "No informado";
  let os = "Dispositivo desconocido";
  const ios = raw.match(/iPhone|iPad/i);
  const iosVer = raw.match(/OS (\d+)[_.](\d+)/i);
  const androidVer = raw.match(/Android (\d+(?:\.\d+)?)/i);
  if (ios) os = `${ios[0]} (iOS${iosVer ? ` ${iosVer[1]}.${iosVer[2]}` : ""})`;
  else if (androidVer) os = `Android ${androidVer[1]}`;
  else if (/Mac OS X/i.test(raw)) os = "macOS";
  else if (/Windows NT/i.test(raw)) os = "Windows";
  else if (/Linux/i.test(raw)) os = "Linux";

  let browser = "Navegador web";
  if (/Edg\//i.test(raw)) browser = "Edge";
  else if (/OPR\//i.test(raw)) browser = "Opera";
  else if (/CriOS|Chrome\//i.test(raw)) browser = "Chrome";
  else if (/FxiOS|Firefox\//i.test(raw)) browser = "Firefox";
  else if (/Safari\//i.test(raw)) browser = "Safari";

  return `${os} · ${browser}`;
}

/** Serialización JSON canónica (claves ordenadas recursivamente) para cálculo determinista de SHA-256. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`);
  return `{${entries.join(",")}}`;
}

export function sha256Hex(data: string | Uint8Array | Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

export function buildConsentSnapshot(input: Omit<ConsentSnapshot, "schema" | "clinic">): {
  snapshot: ConsentSnapshot;
  snapshotJson: string;
  contentSha256: string;
} {
  const snapshot: ConsentSnapshot = {
    schema: "magnolia-consent-fes-v1",
    clinic: { name: CLINIC_NAME, address: CLINIC_ADDRESS },
    ...input,
  };
  const snapshotJson = canonicalJson(snapshot);
  const contentSha256 = sha256Hex(snapshotJson);
  return { snapshot, snapshotJson, contentSha256 };
}

/** Limpia cualquier carácter fuera del rango WinAnsi soportado por las fuentes estándar de pdf-lib. */
function winAnsiSafe(s: string): string {
  return (s || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2026/g, "...")
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x0A\x20-\x7E\xA1-\xFF]/g, "");
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const safe = winAnsiSafe(text);
  const out: string[] = [];
  for (const rawParagraph of safe.split("\n")) {
    const trimmed = rawParagraph.trim();
    if (!trimmed) {
      out.push("");
      continue;
    }
    const isBullet = /^[-*]\s+/.test(trimmed);
    const words = trimmed.split(/\s+/);
    let line = "";
    const indent = isBullet ? "  " : "";
    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        line = candidate;
      } else {
        if (line) out.push(line);
        // Si una sola palabra (ej. hash o URL) supera maxWidth, la partimos por caracteres.
        if (font.widthOfTextAtSize(indent + w, size) > maxWidth) {
          let chunk = indent;
          for (const ch of w) {
            if (font.widthOfTextAtSize(chunk + ch, size) > maxWidth && chunk.length > indent.length) {
              out.push(chunk);
              chunk = indent + ch;
            } else {
              chunk += ch;
            }
          }
          line = chunk;
        } else {
          line = indent + w;
        }
      }
    }
    if (line) out.push(line);
  }
  return out;
}

async function embedDataUrlImage(pdf: PDFDocument, dataUrl?: string): Promise<PDFImage | null> {
  if (!dataUrl || !dataUrl.startsWith("data:image/")) return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const header = dataUrl.slice(0, comma);
  const bytes = Buffer.from(dataUrl.slice(comma + 1), "base64");
  if (!bytes.length) return null;
  try {
    if (header.includes("image/png")) return await pdf.embedPng(bytes);
    if (header.includes("image/jpeg") || header.includes("image/jpg")) return await pdf.embedJpg(bytes);
  } catch {
    return null;
  }
  return null;
}

const COLOR = {
  ink: rgb(0x4a / 255, 0x35 / 255, 0x33 / 255),
  accent: rgb(0x8e / 255, 0x5d / 255, 0x58 / 255),
  muted: rgb(0x6b / 255, 0x53 / 255, 0x50 / 255),
  line: rgb(0xe6 / 255, 0xdb / 255, 0xd7 / 255),
  cream: rgb(0xfa / 255, 0xf6 / 255, 0xf4 / 255),
  white: rgb(1, 1, 1),
};

const PAGE_W = 612; // Carta (Letter) 8.5 in
const PAGE_H = 792; // Carta (Letter) 11 in
const MARGIN_X = 44;
const CONTENT_W = PAGE_W - MARGIN_X * 2;
const FOOTER_Y = 28;
const MIN_Y = 52;

function drawCheckbox(page: PDFPage, x: number, y: number, checked: boolean) {
  const s = 10;
  page.drawRectangle({
    x,
    y,
    width: s,
    height: s,
    borderColor: checked ? COLOR.accent : COLOR.muted,
    borderWidth: 1,
    color: checked ? COLOR.accent : COLOR.white,
  });
  if (checked) {
    page.drawLine({ start: { x: x + 2.2, y: y + 5.2 }, end: { x: x + 4.3, y: y + 2.6 }, thickness: 1.4, color: COLOR.white });
    page.drawLine({ start: { x: x + 4.3, y: y + 2.6 }, end: { x: x + 8.0, y: y + 7.6 }, thickness: 1.4, color: COLOR.white });
  }
}

/** Genera el PDF inmutable del consentimiento informado con sello de firma electrónica y auditoría. */
export async function generateConsentPdf(
  snapshot: ConsentSnapshot,
  contentSha256: string,
  opts: { patientSignatureDataUrl?: string; professionalSignatureDataUrl?: string } = {},
): Promise<{ pdfBytes: Uint8Array; pdfSha256: string }> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Consentimiento Informado ${snapshot.document_code} - ${snapshot.clinic.name}`);
  pdf.setAuthor(snapshot.clinic.name);
  pdf.setSubject(`Consentimiento informado: ${snapshot.procedure}`);
  pdf.setCreator("Magnolia Derm FES v1");
  pdf.setCreationDate(new Date(snapshot.signature.signed_at_utc || Date.now()));

  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  let logoImg: PDFImage | null = null;
  try {
    const logoBytes = await fs.readFile(path.join(process.cwd(), "public", "brand", "wordmark-dark.png"));
    logoImg = await pdf.embedPng(logoBytes);
  } catch {
    logoImg = null;
  }
  const patSigImg = await embedDataUrlImage(pdf, opts.patientSignatureDataUrl);
  const proSigImg = await embedDataUrlImage(pdf, opts.professionalSignatureDataUrl);

  const pages: PDFPage[] = [];
  const addPage = () => {
    const p = pdf.addPage([PAGE_W, PAGE_H]);
    pages.push(p);
    return p;
  };

  let page = addPage();
  let y = PAGE_H - 36;

  const drawHeader = (p: PDFPage, compact: boolean): number => {
    let cy = PAGE_H - 34;
    if (logoImg) {
      const targetH = compact ? 22 : 28;
      const dims = logoImg.scale(targetH / logoImg.height);
      p.drawImage(logoImg, { x: MARGIN_X, y: cy - dims.height + 6, width: dims.width, height: dims.height });
    } else {
      p.drawText("Magnolia Derm", { x: MARGIN_X, y: cy - 10, size: compact ? 15 : 18, font: bold, color: COLOR.ink });
    }

    const codeLabel = winAnsiSafe(snapshot.document_code || "MAGNOLIA-CI");
    const codeW = bold.widthOfTextAtSize(codeLabel, 9.5);
    p.drawText(codeLabel, { x: PAGE_W - MARGIN_X - codeW, y: cy - 2, size: 9.5, font: bold, color: COLOR.accent });

    const dateLabel = winAnsiSafe(snapshot.signature.signed_at_cl);
    const dateW = regular.widthOfTextAtSize(dateLabel, 8.2);
    p.drawText(dateLabel, { x: PAGE_W - MARGIN_X - dateW, y: cy - 14, size: 8.2, font: regular, color: COLOR.muted });

    cy -= compact ? 24 : 30;
    p.drawLine({ start: { x: MARGIN_X, y: cy }, end: { x: PAGE_W - MARGIN_X, y: cy }, thickness: 1, color: COLOR.accent });
    return cy - 16;
  };

  y = drawHeader(page, false);

  // Título principal
  page.drawText("CONSENTIMIENTO INFORMADO", { x: MARGIN_X, y, size: 15, font: bold, color: COLOR.ink });
  y -= 14;
  const subText = winAnsiSafe(`${snapshot.template_name || "Consentimiento clínico"} · ${snapshot.clinic.name}`);
  page.drawText(subText, { x: MARGIN_X, y, size: 9, font: regular, color: COLOR.muted });
  y -= 16;

  // Ficha de identificación (Paciente | Profesional y Procedimiento)
  const colGap = 14;
  const colW = (CONTENT_W - colGap) / 2;
  const leftLines: [string, string][] = [
    ["Paciente:", snapshot.patient.name],
    ["RUT / Ficha:", `${snapshot.patient.rut || "No registrado"} · Ficha N° ${snapshot.patient.ficha || "-"}`],
    ...(snapshot.patient.email ? [["Correo:", snapshot.patient.email] as [string, string]] : []),
  ];
  const proCreds = [
    snapshot.professional.title,
    snapshot.professional.rut ? `RUT ${snapshot.professional.rut}` : "",
    snapshot.professional.rnpi ? `RNPI-SIS ${snapshot.professional.rnpi}` : "",
  ].filter(Boolean).join(" · ");
  const rightLines: [string, string][] = [
    ["Profesional:", snapshot.professional.name],
    ...(proCreds ? [["Registro:", proCreds] as [string, string]] : []),
    ["Procedimiento:", snapshot.procedure],
  ];

  const renderInfoCol = (entries: [string, string][], maxW: number): { label: string; lines: string[] }[] =>
    entries.map(([label, val]) => ({
      label,
      lines: wrapText(val, regular, 8.5, maxW - bold.widthOfTextAtSize(label + " ", 8.5) - 2),
    }));

  const leftParsed = renderInfoCol(leftLines, colW - 18);
  const rightParsed = renderInfoCol(rightLines, colW - 18);
  const countLines = (arr: { lines: string[] }[]) => arr.reduce((s, e) => s + Math.max(1, e.lines.length), 0);
  const infoBoxH = Math.max(countLines(leftParsed), countLines(rightParsed)) * 11.5 + 16;

  page.drawRectangle({
    x: MARGIN_X,
    y: y - infoBoxH,
    width: CONTENT_W,
    height: infoBoxH,
    color: COLOR.cream,
    borderColor: COLOR.line,
    borderWidth: 0.75,
  });

  const drawInfoCol = (parsed: { label: string; lines: string[] }[], startX: number, startY: number) => {
    let cy = startY;
    for (const item of parsed) {
      const lbl = winAnsiSafe(item.label + " ");
      const lblW = bold.widthOfTextAtSize(lbl, 8.5);
      page.drawText(lbl, { x: startX, y: cy, size: 8.5, font: bold, color: COLOR.ink });
      item.lines.forEach((ln, idx) => {
        page.drawText(ln, { x: idx === 0 ? startX + lblW : startX, y: cy, size: 8.5, font: regular, color: COLOR.ink });
        cy -= 11.5;
      });
    }
  };
  drawInfoCol(leftParsed, MARGIN_X + 10, y - 14);
  drawInfoCol(rightParsed, MARGIN_X + colW + colGap, y - 14);
  y -= infoBoxH + 14;

  // Cuerpo del consentimiento
  const bodySize = 9.0;
  const bodyLeading = 12.6;
  const bodyLines = wrapText(snapshot.body, regular, bodySize, CONTENT_W);

  for (const line of bodyLines) {
    if (y - bodyLeading < MIN_Y + 12) {
      page = addPage();
      y = drawHeader(page, true);
    }
    if (line === "") {
      y -= 6;
    } else {
      const labelMatch = line.match(/^(Procedimiento:|Riesgos y efectos posibles:|Declaro que:)(.*)$/i);
      if (labelMatch) {
        const [, prefix, rest] = labelMatch;
        page.drawText(prefix, { x: MARGIN_X, y, size: bodySize, font: bold, color: COLOR.ink });
        if (rest) {
          const pw = bold.widthOfTextAtSize(prefix, bodySize);
          page.drawText(rest, { x: MARGIN_X + pw, y, size: bodySize, font: regular, color: COLOR.ink });
        }
      } else {
        page.drawText(line, { x: MARGIN_X, y, size: bodySize, font: regular, color: COLOR.ink });
      }
      y -= bodyLeading;
    }
  }

  y -= 8;

  // Autorización de registro fotográfico
  const photoBoxH = 58;
  if (y - photoBoxH < MIN_Y + 8) {
    page = addPage();
    y = drawHeader(page, true);
  }
  page.drawRectangle({
    x: MARGIN_X,
    y: y - photoBoxH,
    width: CONTENT_W,
    height: photoBoxH,
    color: COLOR.white,
    borderColor: COLOR.line,
    borderWidth: 0.75,
  });
  page.drawText(winAnsiSafe("AUTORIZACIÓN DE REGISTRO FOTOGRÁFICO"), {
    x: MARGIN_X + 10,
    y: y - 14,
    size: 8.5,
    font: bold,
    color: COLOR.accent,
  });

  drawCheckbox(page, MARGIN_X + 10, y - 32, snapshot.photo_authorization.clinical);
  page.drawText(
    winAnsiSafe(`Uso clínico (ficha y seguimiento exclusivo del equipo tratante): ${snapshot.photo_authorization.clinical ? "AUTORIZO (Sí)" : "NO AUTORIZO (No)"}`),
    { x: MARGIN_X + 26, y: y - 30, size: 8.5, font: regular, color: COLOR.ink },
  );

  drawCheckbox(page, MARGIN_X + 10, y - 48, snapshot.photo_authorization.marketing);
  page.drawText(
    winAnsiSafe(`Publicación educativa en redes sociales y sitio web de Magnolia Derm: ${snapshot.photo_authorization.marketing ? "AUTORIZO (Sí)" : "NO AUTORIZO (No)"}`),
    { x: MARGIN_X + 26, y: y - 46, size: 8.5, font: regular, color: COLOR.ink },
  );

  y -= photoBoxH + 14;

  // Certificado de Firma Electrónica (siempre completo, jamás partido entre páginas)
  const isFesOtp = snapshot.signature.method === "FES_EMAIL_OTP_6";
  const hasDrawnSig = Boolean(patSigImg || proSigImg);
  const certRows: [string, string][] = [
    ["Firmante:", `${snapshot.signature.signer_name}${snapshot.signature.signer_rut ? ` · RUT ${snapshot.signature.signer_rut}` : ""}`],
    [
      "Método de firma:",
      isFesOtp
        ? "Firma Electrónica Simple (FES) validada con código personal OTP de 6 dígitos enviado al correo del paciente"
        : snapshot.signature.method === "PRESENCIAL_TRAZO"
          ? "Firma manuscrita digital capturada presencialmente en clínica"
          : "Firma manuscrita digital capturada a distancia",
    ],
    ...(snapshot.signature.signer_email ? [["Correo verificado:", snapshot.signature.signer_email] as [string, string]] : []),
    ["Fecha y hora (Chile):", `${snapshot.signature.signed_at_cl}  (UTC: ${snapshot.signature.signed_at_utc})`],
    ...(snapshot.signature.signer_ip ? [["IP / Dispositivo:", `${snapshot.signature.signer_ip} · ${snapshot.signature.signer_user_agent}`] as [string, string]] : []),
    ["Código documento:", snapshot.document_code],
    ["Hash SHA-256:", contentSha256],
  ];

  const certInnerW = CONTENT_W - 22;
  const certParsed = certRows.map(([label, val]) => {
    const isHash = label.startsWith("Hash");
    const fontToUse = isHash ? mono : regular;
    const sizeToUse = isHash ? 7.6 : 8.3;
    const lblW = bold.widthOfTextAtSize(label + " ", 8.3);
    const wrapped = wrapText(val, fontToUse, sizeToUse, certInnerW - lblW - 4);
    return { label, wrapped, font: fontToUse, size: sizeToUse, lblW };
  });

  const certLinesCount = certParsed.reduce((s, r) => s + Math.max(1, r.wrapped.length), 0);
  const sigImgBlockH = hasDrawnSig ? 56 : 0;
  const certBoxH = 24 + certLinesCount * 11.5 + sigImgBlockH + 22;

  if (y - certBoxH < MIN_Y) {
    page = addPage();
    y = drawHeader(page, true);
    page.drawText(winAnsiSafe("CERTIFICADO DE FIRMA ELECTRÓNICA Y AUDITORÍA"), { x: MARGIN_X, y, size: 12, font: bold, color: COLOR.ink });
    y -= 16;
  }

  // Marco del certificado
  page.drawRectangle({
    x: MARGIN_X,
    y: y - certBoxH,
    width: CONTENT_W,
    height: certBoxH,
    color: COLOR.cream,
    borderColor: COLOR.accent,
    borderWidth: 1,
  });

  // Barra superior del certificado
  page.drawRectangle({
    x: MARGIN_X,
    y: y - 20,
    width: CONTENT_W,
    height: 20,
    color: COLOR.accent,
  });
  page.drawText(winAnsiSafe("CERTIFICADO DE FIRMA ELECTRÓNICA SIMPLE · LEY 19.799 Y LEY 20.584"), {
    x: MARGIN_X + 10,
    y: y - 13.5,
    size: 8.5,
    font: bold,
    color: COLOR.white,
  });

  let cy = y - 32;
  for (const row of certParsed) {
    const lbl = winAnsiSafe(row.label + " ");
    page.drawText(lbl, { x: MARGIN_X + 10, y: cy, size: 8.3, font: bold, color: COLOR.ink });
    row.wrapped.forEach((ln, idx) => {
      page.drawText(ln, {
        x: MARGIN_X + 10 + (idx === 0 ? row.lblW : 0),
        y: cy,
        size: row.size,
        font: row.font,
        color: COLOR.ink,
      });
      cy -= 11.5;
    });
  }

  if (hasDrawnSig) {
    cy -= 4;
    let sigX = MARGIN_X + 10;
    if (patSigImg) {
      const dims = patSigImg.scale(Math.min(140 / patSigImg.width, 40 / patSigImg.height));
      page.drawRectangle({ x: sigX, y: cy - 42, width: 150, height: 44, color: COLOR.white, borderColor: COLOR.line, borderWidth: 0.6 });
      page.drawImage(patSigImg, { x: sigX + 5, y: cy - 40, width: dims.width, height: dims.height });
      page.drawText("Firma paciente", { x: sigX, y: cy - 51, size: 7.2, font: regular, color: COLOR.muted });
      sigX += 170;
    }
    if (proSigImg) {
      const dims = proSigImg.scale(Math.min(140 / proSigImg.width, 40 / proSigImg.height));
      page.drawRectangle({ x: sigX, y: cy - 42, width: 150, height: 44, color: COLOR.white, borderColor: COLOR.line, borderWidth: 0.6 });
      page.drawImage(proSigImg, { x: sigX + 5, y: cy - 40, width: dims.width, height: dims.height });
      page.drawText("Firma profesional", { x: sigX, y: cy - 51, size: 7.2, font: regular, color: COLOR.muted });
    }
  }

  // Nota legal al pie del certificado
  page.drawText(
    winAnsiSafe("Documento inmutable generado por Magnolia Derm. Cualquier alteración invalida el hash SHA-256 registrado."),
    { x: MARGIN_X + 10, y: y - certBoxH + 7, size: 7.3, font: regular, color: COLOR.muted },
  );

  // Pie de página limpio en todas las páginas (sin URLs ni caracteres sueltos)
  const totalPages = pages.length;
  pages.forEach((p, idx) => {
    p.drawLine({ start: { x: MARGIN_X, y: FOOTER_Y + 12 }, end: { x: PAGE_W - MARGIN_X, y: FOOTER_Y + 12 }, thickness: 0.5, color: COLOR.line });
    const leftFooter = winAnsiSafe(`${snapshot.clinic.name} · ${snapshot.clinic.address} · ${snapshot.document_code}`);
    p.drawText(leftFooter, { x: MARGIN_X, y: FOOTER_Y, size: 7.5, font: regular, color: COLOR.muted });
    const rightFooter = `Página ${idx + 1} de ${totalPages}`;
    const rw = regular.widthOfTextAtSize(rightFooter, 7.5);
    p.drawText(winAnsiSafe(rightFooter), { x: PAGE_W - MARGIN_X - rw, y: FOOTER_Y, size: 7.5, font: regular, color: COLOR.muted });
  });

  const pdfBytes = await pdf.save();
  const pdfSha256 = sha256Hex(pdfBytes);
  return { pdfBytes, pdfSha256 };
}
