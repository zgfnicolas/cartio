// Vista previa de los mails de Cartio (#433): escribe cada plantilla, en HTML y en texto plano,
// en una carpeta temporal para abrirla en el navegador. No envía nada ni toca la base.
//
//   npm run mail:preview -w apps/api
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renderMail, type MailTemplateInput } from '../src/lib/mail/templates.ts';

const ORIGIN = 'http://localhost:5173';
const TOKEN = 'vista_previa_TOKEN-0123456789abcdefghijklmnopqrs';

const samples: MailTemplateInput[] = [
  { kind: 'email_verification', to: 'ana@example.test', name: 'Ana Pérez', token: TOKEN },
  { kind: 'password_reset', to: 'ana@example.test', name: 'Ana Pérez', token: TOKEN },
  {
    kind: 'password_changed',
    to: 'ana@example.test',
    name: 'Ana Pérez',
    changedAt: new Date(),
    device: 'Chrome en Android',
    sessionsClosed: 'all',
  },
  {
    kind: 'owner_welcome',
    to: 'bruno@example.test',
    name: 'Bruno Casas',
    merchantName: 'Café Aurora',
    token: TOKEN,
  },
  { kind: 'registration_attempt', to: 'ana@example.test', name: 'Ana Pérez' },
  {
    kind: 'merchant_onboarding_request',
    to: 'admin@example.test',
    merchantName: 'Helados Polo',
    typeSlug: 'ice_cream_shop',
    address: 'San Martín 500, Corrientes',
    ownerName: 'Carlos Pérez',
    ownerEmail: 'carlos@example.test',
    phone: '+54 379 4401122',
    notes: 'Atendemos de lunes a sábado.',
  },
];

const directory = join(tmpdir(), 'cartio-mail-preview');
mkdirSync(directory, { recursive: true });

for (const sample of samples) {
  const mail = renderMail(sample, ORIGIN);
  writeFileSync(join(directory, `${mail.kind}.html`), mail.html);
  writeFileSync(join(directory, `${mail.kind}.txt`), `Asunto: ${mail.subject}\n\n${mail.text}\n`);
}

console.log(`Mails de muestra en ${directory}`);
