import { webPaths, type MerchantOnboardingRequest } from '@cartio/shared';

type OnboardingMerchantType = MerchantOnboardingRequest['typeSlug'];

export type MailKind =
  | 'email_verification'
  | 'password_reset'
  | 'owner_welcome'
  | 'registration_attempt'
  | 'merchant_onboarding_request';

export type MailTemplateInput =
  | { kind: 'email_verification'; to: string; name: string; token: string }
  | { kind: 'password_reset'; to: string; name: string; token: string }
  | { kind: 'owner_welcome'; to: string; name: string; merchantName: string; token: string }
  | { kind: 'registration_attempt'; to: string; name: string }
  | {
      kind: 'merchant_onboarding_request';
      to: string;
      merchantName: string;
      typeSlug: OnboardingMerchantType;
      address: string;
      ownerName: string;
      ownerEmail: string;
      phone?: string | undefined;
      notes?: string | undefined;
    };

export type Mail = { kind: MailKind; to: string; subject: string; text: string; html: string };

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

/** El token va en el fragmento: no queda en los logs ni viaja en el `Referer` (docs/sad.md). */
export function buildTokenLink(webOrigin: string, path: string, token: string): string {
  return `${webOrigin}${path}#token=${encodeURIComponent(token)}`;
}

// El nombre de pila es la primera palabra del nombre (docs/data_model.md › users).
const firstName = (name: string): string => name.trim().split(/\s+/)[0] ?? '';

const MERCHANT_TYPE_LABELS: Readonly<Record<OnboardingMerchantType, string>> = {
  restaurant: 'Restaurante',
  cafe: 'Cafetería',
  ice_cream_shop: 'Heladería',
  fast_food: 'Comida rápida',
  bakery: 'Panadería',
};

type Content = {
  subject: string;
  greeting: string;
  paragraphs: string[];
  action?: { label: string; url: string; expires: string };
};

function compose(kind: MailKind, to: string, content: Content): Mail {
  const { subject, greeting, paragraphs, action } = content;
  const text = [
    greeting,
    '',
    ...paragraphs,
    ...(action ? ['', `${action.label}: ${action.url}`, action.expires] : []),
    '',
    'Si no esperabas este mail, podés ignorarlo.',
    '— Cartio',
  ].join('\n');

  const html = `<!doctype html>
<html lang="es">
  <body style="font-family: Arial, sans-serif; color: #111111; line-height: 1.5">
    <p>${escapeHtml(greeting)}</p>
${paragraphs.map((paragraph) => `    <p>${escapeHtml(paragraph)}</p>`).join('\n')}
${
  action
    ? `    <p><a href="${escapeHtml(action.url)}">${escapeHtml(action.label)}</a></p>
    <p>${escapeHtml(action.expires)}</p>`
    : ''
}
    <p>Si no esperabas este mail, podés ignorarlo.</p>
    <p>— Cartio</p>
  </body>
</html>`;

  return { kind, to, subject, text, html };
}

/** Arma el mail de cuenta: asunto, texto plano y HTML con los datos del usuario escapados. */
export function renderMail(input: MailTemplateInput, webOrigin: string): Mail {
  if (input.kind === 'merchant_onboarding_request') {
    const safeMerchantSubject = input.merchantName.replace(/[\r\n]+/g, ' ').trim();
    const paragraphs = [
      'Llegó una nueva solicitud para sumar un comercio en Cartio:',
      `Comercio: ${input.merchantName}`,
      `Tipo de comercio: ${MERCHANT_TYPE_LABELS[input.typeSlug]} (${input.typeSlug})`,
      `Dirección: ${input.address}`,
      `Contacto: ${input.ownerName} (${input.ownerEmail})`,
      ...(input.phone ? [`Teléfono: ${input.phone}`] : []),
      ...(input.notes ? [`Notas: ${input.notes}`] : []),
    ];
    return compose(input.kind, input.to, {
      subject: `Nueva solicitud de comercio: ${safeMerchantSubject}`,
      greeting: 'Hola, equipo administrador:',
      paragraphs,
      action: {
        label: 'Cargar comercio en el panel',
        url: `${webOrigin}/admin/comercios/nuevo`,
        expires: 'Revisá los datos antes de darlo de alta desde el panel de administración.',
      },
    });
  }

  const name = firstName(input.name);
  const greeting = name ? `Hola, ${name}:` : 'Hola:';
  switch (input.kind) {
    case 'email_verification':
      return compose(input.kind, input.to, {
        subject: 'Verificá tu email en Cartio',
        greeting,
        paragraphs: ['Gracias por registrarte. Confirmá tu email para empezar a sumar sellos.'],
        action: {
          label: 'Verificar mi email',
          url: buildTokenLink(webOrigin, webPaths.verifyEmail, input.token),
          expires: 'El enlace vence en 24 horas.', // RN-22
        },
      });
    case 'password_reset':
      return compose(input.kind, input.to, {
        subject: 'Recuperá tu contraseña de Cartio',
        greeting,
        paragraphs: ['Pediste cambiar tu contraseña. Elegí una nueva desde este enlace.'],
        action: {
          label: 'Elegir una contraseña nueva',
          url: buildTokenLink(webOrigin, webPaths.resetPassword, input.token),
          expires: 'El enlace vence en 1 hora.', // RN-22
        },
      });
    case 'owner_welcome':
      return compose(input.kind, input.to, {
        subject: 'Tu comercio ya está en Cartio',
        greeting,
        paragraphs: [
          `Dimos de alta ${input.merchantName} en Cartio y quedaste como dueño.`,
          'Definí tu contraseña para entrar al panel del comercio.',
        ],
        action: {
          label: 'Definir mi contraseña',
          url: buildTokenLink(webOrigin, webPaths.setPassword, input.token),
          expires: 'El enlace vence en 24 horas.', // RN-20
        },
      });
    case 'registration_attempt':
      // HU-01: la respuesta del registro es la misma; la dueña del email se entera por acá.
      return compose(input.kind, input.to, {
        subject: 'Alguien intentó registrarse con tu email',
        greeting,
        paragraphs: [
          'Alguien intentó crear una cuenta de Cartio con tu email, que ya está registrado.',
          'Si fuiste vos, iniciá sesión o recuperá tu contraseña desde la app. Si no, no hace falta que hagas nada.',
        ],
      });
  }
}
