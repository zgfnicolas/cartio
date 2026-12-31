# #447 (21.4): semántica y accesibilidad de la web

Sub-issue del spec #443. Solo web y documentación: sin API, sin migración y sin dependencias nuevas.

## Cambios
- "Saltar al contenido" (`components/navigation/skip-link.tsx`), una sola vez en `AppShell`.
- Chips a 44 px (componente base); controles del hero, la cinta y el pie.
- Contraste de los números de los pasos (`ink`).
- El encabezado del panel del asistente pasa a `div`.
- `h1` en los estados de carga y error del panel del dueño.
- Botones de la caja y de la cuenta sin un `aria-label` que difiera del texto visible.
- Título y `noindex` en administración y en editar reseña.

## Verificación
- `npm run test:e2e -w apps/web`: `e2e/accessibility.spec.ts` pasa axe en 390 y 1280 px y revisa `h1`, saltos de título, nombres de navegación y 44 px, y que cada pantalla con sesión conserve un solo `h1` sin sesión, sin datos o con la API fallando. `e2e/session-api.ts` simula la sesión y un dato por listado, validado con los esquemas compartidos.
- `npm run lint:changed`, `npm run typecheck -w apps/web`, `npm run test:web:changed`.

## Límites
- En las pantallas con sesión, axe y 44 px se miden con un solo dato por listado y sin abrir diálogos, formularios de edición ni pestañas. `/mi-qr`, `/escanear`, `/canjes/[redemptionId]`, las métricas y las reseñas del panel se miden sin datos.
- Probar con TalkBack o VoiceOver queda a cargo de una persona.
- Playwright no corre en CI (cambiarlo toca la configuración de CI).
