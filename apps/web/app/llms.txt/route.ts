// `/llms.txt` (#449): texto fijo que describe el sitio para asistentes de IA. No lista comercios ni
// pide datos (ADR 0013).
import { isDemoModeEnabled } from '@/lib/demo-mode';
import { routes } from '@/lib/routes';
import { absoluteUrl, SITE_NAME } from '@/lib/seo/site';

export function GET(): Response {
  const link = (label: string, path: string, detail: string) =>
    `- [${label}](${absoluteUrl(path)}): ${detail}`;
  const text = [
    `# ${SITE_NAME}`,
    '',
    '> Menús de comercios gastronómicos de Corrientes (Argentina), sellos por visita con QR, reseñas',
    '> verificadas y un asistente de IA.',
    '',
    ...(isDemoModeEnabled()
      ? [
          'Es una versión de demostración: los comercios, platos y reseñas publicados son ficticios.',
          '',
        ]
      : []),
    'Los sellos se suman solo con visitas validadas por el servidor, y cada reseña exige una visita',
    'verificada. El asistente responde únicamente con datos cargados en Cartio.',
    '',
    '## Páginas',
    link('Comercios', routes.merchants, 'listado y mapa, con menú, horarios y reseñas.'),
    link('Platos', routes.menuItems, 'platos con precio y puntaje.'),
    link('Quiénes somos', routes.about, 'qué es Cartio y preguntas frecuentes.'),
    link('Sumá tu comercio', routes.merchantOnboarding, 'cómo pedir el alta de un comercio.'),
    link('Términos y privacidad', routes.terms, 'qué datos se tratan y las reglas de uso.'),
    link('Sitemap', '/sitemap.xml', 'todas las páginas públicas.'),
    '',
  ].join('\n');

  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}
