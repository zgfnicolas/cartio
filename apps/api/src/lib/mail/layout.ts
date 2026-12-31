// Diseño común de los mails de Cartio (#433). Tablas con estilos inline, sin imágenes ni
// rastreo: Gmail, Outlook y Apple Mail no soportan CSS moderno y muchos clientes bloquean las
// imágenes remotas. Los colores son los tokens de docs/design.md (nunca texto blanco sobre naranja).

export type MailDetail = { label: string; value: string };

export type MailContent = {
  /** Texto que la bandeja muestra junto al asunto. */
  preheader: string;
  title: string;
  greeting: string;
  paragraphs: string[];
  details?: MailDetail[];
  action?: { label: string; url: string };
  expires?: string;
  securityNote?: string;
  /** Por qué recibió el mail. Va en el pie. */
  reason: string;
};

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char] ?? char);
}

const COLORS = {
  cream: '#fff6e9',
  paper: '#ffffff',
  sunken: '#f6eddc',
  ink: '#111111',
  inkMuted: '#5c5650',
  orange: '#ff6125',
  blue: '#375ac7',
} as const;

const FONT = "-apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif";
const FOOTER_LINE = 'Cartio · Corrientes, Argentina';

// Relleno invisible: sin esto la bandeja completa el texto de vista previa con el cuerpo del mail.
const PREHEADER_FILLER = '&#8204;&nbsp;'.repeat(60);

function renderDetails(details: MailDetail[]): string {
  const rows = details
    .map(
      ({ label, value }) => `<tr>
              <td style="padding:4px 12px 4px 0;font:400 14px/20px ${FONT};color:${COLORS.inkMuted};vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td>
              <td style="padding:4px 0;font:600 14px/20px ${FONT};color:${COLORS.ink};vertical-align:top">${escapeHtml(value)}</td>
            </tr>`,
    )
    .join('\n            ');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0">
          <tr><td bgcolor="${COLORS.sunken}" style="background:${COLORS.sunken};border-radius:8px;padding:12px 16px">
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
            ${rows}
            </table>
          </td></tr>
        </table>`;
}

function renderButton(label: string, url: string): string {
  // El relleno va en el <a> y el fondo en la celda: así el botón se ve completo también en Outlook.
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 8px">
          <tr><td bgcolor="${COLORS.orange}" style="background:${COLORS.orange};border:2px solid ${COLORS.ink};border-radius:8px">
            <a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 24px;font:700 16px/18px ${FONT};color:${COLORS.ink};text-decoration:none">${escapeHtml(label)}</a>
          </td></tr>
        </table>
        <p style="margin:8px 0 0;font:400 13px/20px ${FONT};color:${COLORS.inkMuted}">¿El botón no funciona? Copiá y pegá este enlace en el navegador:</p>
        <p style="margin:4px 0 0;font:400 13px/20px ${FONT};word-break:break-all"><a href="${escapeHtml(url)}" style="color:${COLORS.blue}">${escapeHtml(url)}</a></p>`;
}

/** Arma el HTML y el texto plano de un mail con el diseño común. Todo dato se escapa acá. */
export function renderLayout(content: MailContent): { html: string; text: string } {
  const { preheader, title, greeting, paragraphs, details, action, expires, securityNote, reason } =
    content;

  const paragraphsHtml = paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:16px 0 0;font:400 16px/24px ${FONT};color:${COLORS.ink}">${escapeHtml(paragraph)}</p>`,
    )
    .join('\n        ');
  const mutedParagraph = (value: string) =>
    `<p style="margin:12px 0 0;font:400 14px/20px ${FONT};color:${COLORS.inkMuted}">${escapeHtml(value)}</p>`;

  const html = `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="supported-color-schemes" content="light">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:${COLORS.cream}">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${COLORS.cream}">${escapeHtml(preheader)}${PREHEADER_FILLER}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${COLORS.cream}" style="background:${COLORS.cream}">
      <tr><td align="center" style="padding:32px 16px">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
          <tr><td style="padding:0 0 16px;font:800 28px/32px ${FONT};color:${COLORS.ink}">
            <span style="color:${COLORS.orange}">&#9632;</span> cartio
          </td></tr>
          <tr><td bgcolor="${COLORS.paper}" style="background:${COLORS.paper};border:2px solid ${COLORS.ink};border-radius:12px;box-shadow:4px 4px 0 ${COLORS.ink};padding:28px 24px">
        <h1 style="margin:0;font:800 24px/30px ${FONT};color:${COLORS.ink}">${escapeHtml(title)}</h1>
        <p style="margin:16px 0 0;font:400 16px/24px ${FONT};color:${COLORS.ink}">${escapeHtml(greeting)}</p>
        ${paragraphsHtml}
        ${details && details.length > 0 ? renderDetails(details) : ''}
        ${action ? renderButton(action.label, action.url) : ''}
        ${expires ? mutedParagraph(expires) : ''}
        ${securityNote ? mutedParagraph(securityNote) : ''}
          </td></tr>
          <tr><td style="padding:20px 8px 0;font:400 13px/20px ${FONT};color:${COLORS.inkMuted}">
            <p style="margin:0">${escapeHtml(reason)}</p>
            <p style="margin:8px 0 0">${FOOTER_LINE}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  const text = [
    title,
    '',
    greeting,
    '',
    ...paragraphs.flatMap((paragraph) => [paragraph, '']),
    ...(details && details.length > 0
      ? [...details.map(({ label, value }) => `${label}: ${value}`), '']
      : []),
    ...(action ? [`${action.label}: ${action.url}`] : []),
    ...(expires ? [expires] : []),
    ...(securityNote ? [securityNote] : []),
    ...(action || expires || securityNote ? [''] : []),
    '—',
    reason,
    FOOTER_LINE,
  ].join('\n');

  return { html, text };
}
