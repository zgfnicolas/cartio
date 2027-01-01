# #449 (21.6): SEO y AEO

Sub-issue del spec #443. Solo web y documentación: sin API, sin migración, sin dependencias ni variables de entorno nuevas.

## Cambios
- `lib/seo/`: dirección del sitio, `pageMetadata`, JSON-LD y slugs para el sitemap.
- `app/robots.ts`, `app/sitemap.ts`, `app/llms.txt/route.ts` y `public/og.jpg` (1200 × 630).
- JSON-LD en la portada, la ficha y Quiénes somos.
- Ficha inexistente o desactivada (`RN-24`): `noindex`, sin canonical.
- `metadata.ts` usa `serverApiGet`, sin caché; el JSON-LD sale del perfil que lee la precarga. Con caché, un comercio desactivado seguía publicado (reproducido con una compilación de producción).
- `server-api.ts` suma `revalidateSeconds`, que usa el sitemap; su recorrido tiene un plazo de 10 s.
- "Página pública" se lee como página indexable: las que llevan `noindex` (`/demo`, `/asistente` y las de contraseña y email) no llevan canonical ni tarjetas.
- ADR 0013, `sad.md`, `deployment.md` y CHANGELOG.

## Decisión: las fichas de demo no se indexan
Los comercios de producción son ficticios y usan direcciones reales de Corrientes. Mientras
`NEXT_PUBLIC_DEMO_MODE` esté activo, las fichas llevan `noindex` y quedan fuera del sitemap. Se
aparta del criterio del issue ("el sitemap lista los comercios activos") solo en ese modo.

## Verificación
- `src/lib/seo/seo.test.ts`, `json-ld.test.tsx`, los de la ficha, `app/public-metadata.test.ts` y `e2e/seo.spec.ts`.
- Después de publicar: validador de datos estructurados de Google y alta en Search Console.
