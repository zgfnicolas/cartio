# Plan: estilos del overlay de desarrollo de Next y páginas de error (#185)

Fecha: 2026-12-11 · Spec 8 (#21) · Rama: `fix/185-estilos-overlay-y-errores`
Estado: fases 1 y 2 completas; la 2, pendiente de revisión.

## Objetivo y alcance

La CSP de `apps/web/src/lib/security-headers.ts` pone `style-src 'self' 'nonce-…'` también en desarrollo. Las herramientas de desarrollo de Next 16.4 insertan `<style>` sin nonce y usan atributos `style`, así que el botón de Next y los overlays de error salen sin estilos. Además no hay `app/error.tsx` ni `app/global-error.tsx`: en producción un error de código cae en el "Application error" genérico de Next, con estilos inline que la CSP bloquea.

Fuera de alcance: cambiar la CSP de producción y rediseñar la 404.

## Convivencia con #198

#198 avanza en paralelo y toca `app/layout.tsx`, `globals.css`, `components/ui/*` (suma `Banner`, `EmptyState` y otros), `design.md` y `screens.md`. Este ticket no edita ninguno de esos archivos:

- Las páginas de error usan solo `Button` y `Card`, que #198 no modifica, y no esperan a los componentes nuevos.
- `global-error.tsx` importa `globals.css`, pero no las fuentes de `next/font`: sacarlas a un módulo obligaría a editar `layout.tsx`. Usa la tipografía de respaldo, aceptable para un caso que solo pasa si falla el layout raíz.

## Fase 1 · CSP de desarrollo

| Archivo | Cambio |
| --- | --- |
| `apps/web/src/lib/security-headers.ts` | `style-src` es `'self' 'unsafe-inline'` en desarrollo y `'self' 'nonce-…'` en producción, con el porqué en el comentario |
| `apps/web/src/lib/security-headers.test.ts` | Casos de `style-src` en producción y en desarrollo; en desarrollo el resto de las directivas, salvo `script-src` (`'unsafe-eval'`), es igual al de producción |
| `apps/web/src/components/style-nonce.tsx` | Comentario: el nonce hace falta en producción; en desarrollo entra por `'unsafe-inline'` |
| `docs/adr/0013-nextjs-frontend.md`, `docs/sad.md` | Por qué `style-src` difiere entre entornos |
| `CHANGELOG.md` | Entrada en `[Sin publicar]` › Corregido |

`StyleNonce` (Radix) no cambia: en desarrollo su `<style nonce>` entra por `'unsafe-inline'` y en producción por el nonce.

## Fase 2 · Páginas de error

- `apps/web/src/components/error-screen.tsx` (cliente): mismo esqueleto que `app/not-found.tsx` (`main` centrado, `h1` display, `Card` con el texto y `Button` "Reintentar"). Recibe `onRetry`. Textos: "Algo salió mal" y "No pudimos mostrar esta página. Probá de nuevo en un momento.". Pone el `<title>Algo salió mal · Cartio</title>`, que React lleva al `<head>`, porque los componentes de error no pueden exportar `metadata`. Nunca muestra `error.message` ni `digest`.
- `apps/web/app/error.tsx` (`'use client'`): solo `ErrorScreen` con `retry()`.
- `apps/web/app/global-error.tsx` (`'use client'`): `<html lang="es-AR">` y `<body>` propios, importa `@/styles/globals.css` y renderiza `ErrorScreen` con `retry()`.
- Tests con Vitest, Testing Library y `expectNoAxeViolations`, como `not-found.test.tsx`: título, "Reintentar" llama a `retry`, no aparece el mensaje del error y no hay violaciones de axe. `global-error.test.tsx` revisa el HTML con `renderToStaticMarkup`, porque un `<html>` no se puede montar dentro del contenedor de Testing Library.

### Decisión: `retry()` en vez de `reset()`

El ticket pide "Reintentar" con `reset()`. En Next 16.4 el componente de error recibe también `retry()`, y la documentación lo recomienda: vuelve a pedir los Server Components y vuelve a renderizar, mientras que `reset()` solo vuelve a renderizar, y casi siempre falla otra vez. Se usa `retry()`.

## Verificación

- `npm test`, `npm run lint`, `npm run typecheck` y `npm run format:check`.
- Con `next dev` en el navegador: el botón de Next con estilos y sin violaciones de `style-src` en la consola; el overlay de compilación (error de sintaxis temporal) y el de ejecución (componente que tira) con estilos. Los errores forzados se revierten.
- Con `next build && next start` y un error forzado temporal: la página de error de Cartio con estilos y sin violaciones de CSP; lo mismo para `global-error` con un error en el layout. Se revierte después.
- `/evaluate` antes del PR.

### Resultado (2026-12-11)

- Desarrollo: el botón de Next y su menú, el overlay de ejecución y el de compilación se ven con estilos, sin violaciones de CSP.
- Producción: `error.tsx` se ve con estilos bajo la CSP con nonce y "Reintentar" vuelve a mostrarla si el error sigue; `global-error.tsx` arma su documento en `es-AR`, con los colores de Cartio y la tipografía del sistema. Sin violaciones de CSP en ninguno.
- Radix con `StyleNonce`, en los dos entornos: el diálogo "Más filtros" se abre, traba el scroll y su `<style>` de `react-remove-scroll` lleva el nonce. En `next dev` con `style-src 'self' 'unsafe-inline'` y en `next start` con `style-src 'self' 'nonce-…'`, sin violaciones.
