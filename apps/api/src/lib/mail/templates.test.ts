import assert from 'node:assert/strict';
import { describe, it } from 'vitest';
import { escapeHtml } from './layout.ts';
import { buildTokenLink, renderMail, type MailTemplateInput } from './templates.ts';

const ORIGIN = 'https://cartio.example.test';
const TOKEN = 'abc_DEF-123';

const inputs: Array<Exclude<MailTemplateInput, { kind: 'merchant_onboarding_request' }>> = [
  { kind: 'email_verification', to: 'a@example.test', name: 'Ana Pérez', token: TOKEN },
  { kind: 'password_reset', to: 'a@example.test', name: 'Ana Pérez', token: TOKEN },
  {
    kind: 'owner_welcome',
    to: 'a@example.test',
    name: 'Ana Pérez',
    merchantName: 'Café <b>Centro</b>',
    token: TOKEN,
  },
  { kind: 'registration_attempt', to: 'a@example.test', name: 'Ana Pérez' },
  {
    kind: 'password_changed',
    to: 'a@example.test',
    name: 'Ana Pérez',
    changedAt: new Date('2026-12-31T17:05:00Z'),
    device: 'Chrome en Android',
    sessionsClosed: 'all',
  },
];

const onboardingInput: Extract<MailTemplateInput, { kind: 'merchant_onboarding_request' }> = {
  kind: 'merchant_onboarding_request',
  to: 'admin@cartio.example.test',
  merchantName: 'Helados Polo',
  typeSlug: 'ice_cream_shop',
  address: 'San Martín 500',
  ownerName: 'Carlos Pérez',
  ownerEmail: 'carlos@example.test',
  phone: '+54 379 4401122',
  notes: 'Lunes a sábado',
};
const allInputs: MailTemplateInput[] = [...inputs, onboardingInput];

/** Busca el ejemplo por `kind`, sin depender del orden de `inputs`. */
function byKind<K extends MailTemplateInput['kind']>(
  kind: K,
): Extract<MailTemplateInput, { kind: K }> {
  const found = allInputs.find((input) => input.kind === kind);
  if (!found) throw new Error(`Falta el ejemplo de ${kind}`);
  return found as Extract<MailTemplateInput, { kind: K }>;
}

describe('escapeHtml', () => {
  it('escapa los caracteres especiales de HTML', () => {
    assert.equal(
      escapeHtml(`<a href="x">'&'</a>`),
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });
});

describe('buildTokenLink', () => {
  it('pone el token en el fragmento, nunca en el query', () => {
    const link = buildTokenLink(ORIGIN, '/verificar-email', 'a b&c');
    assert.equal(link, 'https://cartio.example.test/verificar-email#token=a%20b%26c');
    assert.equal(new URL(link).search, '');
  });
});

describe('renderMail', () => {
  it('escapa el nombre en el HTML de todas las plantillas', () => {
    for (const input of inputs) {
      const mail = renderMail({ ...input, name: '<script>alert(1)</script> Pérez' }, ORIGIN);
      assert.ok(!mail.html.includes('<script>'), input.kind);
      assert.ok(mail.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), input.kind);
    }
  });

  it('saluda con el nombre de pila', () => {
    const mail = renderMail(byKind('email_verification'), ORIGIN);
    assert.match(mail.text, /^Hola, Ana:$/m);
  });

  it('sin nombre saluda solo con "Hola:"', () => {
    const mail = renderMail(
      { kind: 'email_verification', to: 'a@example.test', name: '   ', token: TOKEN },
      ORIGIN,
    );
    assert.match(mail.text, /^Hola:$/m);
  });

  it('rn22 el enlace de verificación lleva el token en el fragmento y vence en 24 horas', () => {
    const mail = renderMail(byKind('email_verification'), ORIGIN);
    assert.equal(mail.subject, 'Te damos la bienvenida a Cartio: creá tu contraseña');
    assert.ok(mail.text.includes(`${ORIGIN}/verificar-email#token=${TOKEN}`));
    assert.ok(mail.html.includes(`${ORIGIN}/verificar-email#token=${TOKEN}`));
    assert.match(mail.text, /24 horas/);
    assert.ok(!mail.text.includes('?token='));
  });

  it('rn22 el enlace de recuperación vence en 1 hora', () => {
    const mail = renderMail(byKind('password_reset'), ORIGIN);
    assert.ok(mail.text.includes(`${ORIGIN}/recuperar-contrasena#token=${TOKEN}`));
    assert.match(mail.text, /1 hora/);
  });

  it('rn20 la bienvenida del dueño escapa el nombre del comercio y vence en 24 horas', () => {
    const mail = renderMail(byKind('owner_welcome'), ORIGIN);
    assert.ok(mail.text.includes(`${ORIGIN}/definir-contrasena#token=${TOKEN}`));
    assert.ok(mail.html.includes('Café &lt;b&gt;Centro&lt;/b&gt;'));
    assert.match(mail.text, /24 horas/);
  });

  it('el aviso de intento de registro no lleva ningún enlace con token', () => {
    const mail = renderMail(byKind('registration_attempt'), ORIGIN);
    assert.ok(!mail.text.includes('#token='));
    assert.ok(!mail.html.includes('#token='));
  });

  it('todas las plantillas comparten el diseño de marca, con texto de vista previa y versión en texto plano (#433)', () => {
    for (const input of allInputs) {
      const mail = renderMail(input, ORIGIN);
      assert.match(mail.html, /^<!doctype html>\n<html lang="es">/, input.kind);
      assert.ok(mail.html.includes('name="color-scheme" content="light"'), input.kind);
      assert.ok(mail.html.includes('max-width:560px'), input.kind);
      assert.ok(mail.html.includes('role="presentation"'), input.kind);
      assert.ok(mail.html.includes('<h1 '), input.kind);
      assert.ok(mail.html.includes('Cartio · Corrientes, Argentina'), input.kind);
      assert.ok(mail.text.includes('Cartio · Corrientes, Argentina'), input.kind);
      assert.ok(mail.subject.length > 0 && !/[\r\n]/.test(mail.subject), input.kind);
    }
  });

  it('ninguna plantilla lleva imágenes, rastreo ni enlaces fuera de la web (#433, RNF-09)', () => {
    for (const input of allInputs) {
      const mail = renderMail(input, ORIGIN);
      assert.ok(!mail.html.includes('<img'), input.kind);
      assert.ok(!/utm_/.test(mail.html + mail.text), input.kind);
      const hrefs = [...mail.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      for (const href of hrefs) assert.ok(href?.startsWith(ORIGIN), `${input.kind}: ${href}`);
    }
  });

  it('el botón y el enlace en texto apuntan a la misma URL, y el botón lleva texto ink sobre naranja', () => {
    for (const input of allInputs) {
      const mail = renderMail(input, ORIGIN);
      const hrefs = [...mail.html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]);
      assert.equal(hrefs.length, 2, input.kind);
      assert.equal(hrefs[0], hrefs[1], input.kind);
      assert.ok(mail.text.includes(String(hrefs[0])), input.kind);
      assert.ok(mail.html.includes('background:#ff6125'), input.kind);
      assert.ok(!/color:#ffffff;text-decoration:none/.test(mail.html), input.kind);
    }
  });

  it('rn22 el aviso de contraseña cambiada muestra fecha en horario de Argentina, dispositivo y sesiones', () => {
    const mail = renderMail(byKind('password_changed'), ORIGIN);
    assert.equal(mail.kind, 'password_changed');
    assert.equal(mail.subject, 'Cambiaste tu contraseña de Cartio');
    assert.ok(mail.text.includes('Fecha: 31/12/2026 14:05 (hora de Argentina)'));
    assert.ok(mail.text.includes('Dispositivo: Chrome en Android'));
    assert.ok(mail.text.includes('Sesiones: Cerramos todas tus sesiones'));
    assert.ok(mail.text.includes(`Recuperar mi cuenta: ${ORIGIN}/recuperar-contrasena`));
    assert.ok(!mail.text.includes('#token='));
    assert.ok(!mail.html.includes('#token='));
  });

  it('rn22 el aviso de contraseña cambiada sin dispositivo conocido lo dice y cubre los tres alcances', () => {
    const base = byKind('password_changed');
    const unknown = renderMail({ ...base, device: null }, ORIGIN);
    assert.ok(unknown.text.includes('Dispositivo: Un dispositivo desconocido'));
    const others = renderMail({ ...base, sessionsClosed: 'others' }, ORIGIN);
    assert.ok(others.text.includes('Sesiones: Cerramos tus otras sesiones'));
    const none = renderMail({ ...base, sessionsClosed: 'none' }, ORIGIN);
    assert.ok(none.text.includes('Sesiones: Tus otras sesiones siguen abiertas'));
  });

  it('el aviso de contraseña cambiada respeta la zona horaria que recibe', () => {
    const base = byKind('password_changed');
    const mail = renderMail(base, ORIGIN, { timeZone: 'UTC' });
    assert.ok(mail.text.includes('Fecha: 31/12/2026 17:05'));
    assert.ok(!mail.text.includes('hora de Argentina'));
  });

  it.each([
    ['2026-12-31T02:30:00Z', '30/12/2026 23:30'],
    ['2027-01-01T02:59:59Z', '31/12/2026 23:59'],
    ['2027-01-01T03:00:00Z', '01/01/2027 00:00'],
  ])('rn40 el aviso de contraseña cambiada usa el día de Argentina: %s es %s', (instant, shown) => {
    const mail = renderMail(
      { ...byKind('password_changed'), changedAt: new Date(instant) },
      ORIGIN,
    );
    assert.ok(mail.text.includes(`Fecha: ${shown} (hora de Argentina)`), mail.text);
  });

  it('escapa en el HTML los datos nuevos del diseño: comercio en el título, dispositivo y detalles', () => {
    const welcome = renderMail(
      { ...byKind('owner_welcome'), merchantName: '<b>Café</b> & "Co"' },
      ORIGIN,
    );
    assert.ok(!welcome.html.includes('<b>Café</b>'));
    assert.ok(welcome.html.includes('&lt;b&gt;Café&lt;/b&gt; &amp; &quot;Co&quot;'));
    assert.ok(welcome.html.includes('<title>&lt;b&gt;Café'));

    const changed = renderMail({ ...byKind('password_changed'), device: '<i>Chrome</i>' }, ORIGIN);
    assert.ok(!changed.html.includes('<i>Chrome</i>'));
    assert.ok(changed.html.includes('&lt;i&gt;Chrome&lt;/i&gt;'));
  });

  it('rn20 el asunto de la bienvenida del dueño no admite saltos de línea', () => {
    const mail = renderMail(
      {
        kind: 'owner_welcome',
        to: 'a@example.test',
        name: 'Ana',
        merchantName: 'Café\r\nCentro',
        token: TOKEN,
      },
      ORIGIN,
    );
    assert.equal(mail.subject, 'Café Centro ya está en Cartio');
  });

  it('arma la solicitud de comercio escapando HTML, sanitizando el asunto y enlazando al panel admin (#291)', () => {
    const withOptionals = renderMail(
      {
        kind: 'merchant_onboarding_request',
        to: 'admin@cartio.example.test',
        merchantName: 'Café <script>alert(1)</script>\r\nSur',
        typeSlug: 'cafe',
        address: 'Junín & Salta <b>1420</b>',
        ownerName: 'Lucía "Lu" <Gómez>',
        ownerEmail: 'lucia@example.test',
        phone: '+54 379 <4401122>',
        notes: 'Lunes a sábado & feriados',
      },
      ORIGIN,
    );

    assert.equal(withOptionals.to, 'admin@cartio.example.test');
    assert.equal(
      withOptionals.subject,
      'Nueva solicitud de comercio: Café <script>alert(1)</script> Sur',
    );
    assert.ok(!withOptionals.html.includes('<script>'));
    assert.ok(!withOptionals.html.includes('<b>'));
    assert.ok(withOptionals.html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
    assert.ok(withOptionals.html.includes('Junín &amp; Salta &lt;b&gt;1420&lt;/b&gt;'));
    assert.ok(
      withOptionals.html.includes('Lucía &quot;Lu&quot; &lt;Gómez&gt; (lucia@example.test)'),
    );
    assert.ok(withOptionals.html.includes('Tipo de comercio: Cafetería (cafe)'));
    assert.ok(withOptionals.html.includes('Teléfono: +54 379 &lt;4401122&gt;'));
    assert.ok(withOptionals.html.includes('Notas: Lunes a sábado &amp; feriados'));
    assert.ok(withOptionals.html.includes(`${ORIGIN}/admin/comercios/nuevo`));
    assert.ok(withOptionals.text.includes('Comercio: Café <script>alert(1)</script>\r\nSur'));
    assert.ok(withOptionals.text.includes('Tipo de comercio: Cafetería (cafe)'));
    assert.ok(withOptionals.text.includes('Dirección: Junín & Salta <b>1420</b>'));
    assert.ok(withOptionals.text.includes('Contacto: Lucía "Lu" <Gómez> (lucia@example.test)'));

    const withoutOptionals = renderMail(
      {
        kind: 'merchant_onboarding_request',
        to: 'admin@cartio.example.test',
        merchantName: 'Helados Polo',
        typeSlug: 'ice_cream_shop',
        address: 'San Martín 500',
        ownerName: 'Carlos Pérez',
        ownerEmail: 'carlos@example.test',
      },
      ORIGIN,
    );
    assert.ok(!withoutOptionals.text.includes('Teléfono:'));
    assert.ok(!withoutOptionals.text.includes('Notas:'));
  });
});
