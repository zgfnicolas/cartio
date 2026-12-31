import { webPaths, type MerchantOnboardingRequest } from '@cartio/shared';
import { renderLayout, type MailContent } from './layout.ts';

type OnboardingMerchantType = MerchantOnboardingRequest['typeSlug'];

export type MailKind =
  | 'email_verification'
  | 'password_reset'
  | 'owner_welcome'
  | 'registration_attempt'
  | 'password_changed'
  | 'merchant_onboarding_request';

export type MailTemplateInput =
  | { kind: 'email_verification'; to: string; name: string; token: string }
  | { kind: 'password_reset'; to: string; name: string; token: string }
  | { kind: 'owner_welcome'; to: string; name: string; merchantName: string; token: string }
  | { kind: 'registration_attempt'; to: string; name: string }
  | {
      kind: 'password_changed';
      to: string;
      name: string;
      changedAt: Date;
      /** "Chrome en Android", o `null` si el navegador no se pudo identificar. */
      device: string | null;
      sessionsClosed: 'all' | 'others' | 'none';
    }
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

const DEFAULT_TIME_ZONE = 'America/Argentina/Buenos_Aires';

export type RenderMailOptions = { timeZone?: string };

/** "31/12/2026 14:05 (hora de Argentina)", sin depender del formato regional de cada ICU. */
function formatChangedAt(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('es-AR', {
    timeZone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  const zone = timeZone === DEFAULT_TIME_ZONE ? ' (hora de Argentina)' : '';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}${zone}`;
}

const SESSIONS_CLOSED_LABEL = {
  all: 'Cerramos todas tus sesiones',
  others: 'Cerramos tus otras sesiones',
  none: 'Tus otras sesiones siguen abiertas',
} as const;

const oneLine = (value: string): string => value.replace(/[\r\n]+/g, ' ').trim();

function composeMail(kind: MailKind, to: string, subject: string, content: MailContent): Mail {
  const { html, text } = renderLayout(content);
  return { kind, to, subject, text, html };
}

/** Arma el mail de cuenta: asunto, texto plano y HTML con los datos del usuario escapados. */
export function renderMail(
  input: MailTemplateInput,
  webOrigin: string,
  options: RenderMailOptions = {},
): Mail {
  if (input.kind === 'merchant_onboarding_request') {
    const merchantSubject = oneLine(input.merchantName);
    return composeMail(input.kind, input.to, `Nueva solicitud de comercio: ${merchantSubject}`, {
      preheader: `${merchantSubject} quiere sumarse a Cartio.`,
      title: 'Nueva solicitud de comercio',
      greeting: 'Hola, equipo administrador:',
      paragraphs: [
        'Llegó una nueva solicitud para sumar un comercio en Cartio:',
        `Comercio: ${input.merchantName}`,
        `Tipo de comercio: ${MERCHANT_TYPE_LABELS[input.typeSlug]} (${input.typeSlug})`,
        `Dirección: ${input.address}`,
        `Contacto: ${input.ownerName} (${input.ownerEmail})`,
        ...(input.phone ? [`Teléfono: ${input.phone}`] : []),
        ...(input.notes ? [`Notas: ${input.notes}`] : []),
      ],
      action: { label: 'Cargar en el panel', url: `${webOrigin}${webPaths.adminNewMerchant}` },
      securityNote: 'Revisá los datos antes de darlo de alta desde el panel de administración.',
      reason: 'Recibiste este mail porque sos el contacto de administración de Cartio.',
    });
  }

  const name = firstName(input.name);
  const greeting = name ? `Hola, ${name}:` : 'Hola:';
  switch (input.kind) {
    case 'email_verification':
      return composeMail(
        input.kind,
        input.to,
        'Te damos la bienvenida a Cartio: creá tu contraseña',
        {
          preheader: 'Elegí tu contraseña para terminar de crear tu cuenta.',
          title: 'Te damos la bienvenida a Cartio',
          greeting,
          paragraphs: [
            'Gracias por registrarte. Con tu cuenta vas a poder sumar sellos, canjear recompensas y dejar reseñas verificadas.',
            'Para terminar, elegí tu contraseña. Con ese paso también confirmamos tu email.',
          ],
          action: {
            label: 'Crear mi contraseña',
            url: buildTokenLink(webOrigin, webPaths.verifyEmail, input.token),
          },
          expires: 'El enlace vence en 24 horas.', // RN-22
          securityNote: 'Si no creaste una cuenta en Cartio, podés ignorar este mail.',
          reason: 'Recibiste este mail porque alguien se registró en Cartio con esta dirección.',
        },
      );
    case 'password_reset':
      return composeMail(input.kind, input.to, 'Elegí una contraseña nueva para Cartio', {
        preheader: 'Pediste cambiar tu contraseña.',
        title: 'Elegí una contraseña nueva',
        greeting,
        paragraphs: ['Pediste cambiar tu contraseña. Elegí una nueva desde este enlace.'],
        action: {
          label: 'Elegir contraseña nueva',
          url: buildTokenLink(webOrigin, webPaths.resetPassword, input.token),
        },
        expires: 'El enlace vence en 1 hora.', // RN-22
        securityNote: 'Si no lo pediste, ignorá este mail: tu contraseña no cambia.',
        reason:
          'Recibiste este mail porque se pidió recuperar la contraseña de tu cuenta de Cartio.',
      });
    case 'owner_welcome': {
      const merchantName = oneLine(input.merchantName);
      return composeMail(input.kind, input.to, `${merchantName} ya está en Cartio`, {
        preheader: 'Definí tu contraseña para entrar al panel.',
        title: `${merchantName} ya está en Cartio`,
        greeting,
        paragraphs: [
          `Dimos de alta ${merchantName} en Cartio y quedaste como dueño.`,
          'Definí tu contraseña para entrar al panel y empezar a cargar tu menú, tu programa de sellos y tu equipo.',
        ],
        action: {
          label: 'Definir mi contraseña',
          url: buildTokenLink(webOrigin, webPaths.setPassword, input.token),
        },
        expires: 'El enlace vence en 24 horas.', // RN-20
        securityNote: 'Si no esperabas este mail, podés ignorarlo.',
        reason: 'Recibiste este mail porque te dieron de alta como dueño de un comercio en Cartio.',
      });
    }
    case 'password_changed':
      return composeMail(input.kind, input.to, 'Cambiaste tu contraseña de Cartio', {
        preheader: 'Tu contraseña de Cartio se cambió hace un momento.',
        title: 'Cambiaste tu contraseña',
        greeting,
        paragraphs: [
          'La contraseña de tu cuenta de Cartio se cambió. Estos son los datos del cambio:',
        ],
        details: [
          {
            label: 'Fecha',
            value: formatChangedAt(input.changedAt, options.timeZone ?? DEFAULT_TIME_ZONE),
          },
          { label: 'Dispositivo', value: input.device ?? 'Un dispositivo desconocido' },
          { label: 'Sesiones', value: SESSIONS_CLOSED_LABEL[input.sessionsClosed] },
        ],
        action: {
          label: 'Recuperar mi cuenta',
          url: `${webOrigin}${webPaths.resetPassword}`,
        },
        securityNote:
          'Si no fuiste vos, recuperá tu cuenta ahora: elegí una contraseña nueva y cerrá las sesiones que no reconozcas.',
        reason: 'Recibiste este mail porque se cambió la contraseña de tu cuenta de Cartio.',
      });
    case 'registration_attempt':
      // HU-01: la respuesta del registro es la misma; la dueña del email se entera por acá.
      return composeMail(input.kind, input.to, 'Alguien intentó registrarse con tu email', {
        preheader: 'Tu cuenta sigue igual.',
        title: 'Alguien intentó registrarse con tu email',
        greeting,
        paragraphs: [
          'Alguien intentó crear una cuenta de Cartio con tu email, que ya está registrado. Tu cuenta sigue igual.',
          'Si fuiste vos, ingresá o recuperá tu contraseña desde la app. Si no, no hace falta que hagas nada.',
        ],
        action: { label: 'Ingresar', url: `${webOrigin}${webPaths.login}` },
        reason: 'Recibiste este mail porque alguien usó tu dirección para registrarse en Cartio.',
      });
  }
}
