# Plan #314: documentar qué corre en el servidor y qué en el navegador

Ticket #314 (cierre de la devolución del curso, después de #301, #302 y #310). Rama `docs/314-servidor-y-navegador`. PR hacia `develop` con `Closes #314`.

## Decisiones

- **Solo documentación:** producción ya cumple lo técnico (listados desde el servidor, `proxy.ts` y tres Server Actions públicos). Lo que falta es que se vea y que ningún documento diga lo contrario.
- **Descartado: sacar `'use client'` de componentes sueltos.** Se midió y no cambia qué viaja al navegador: `deactivation-done` y `redemption-code-box` los importan componentes que ya son de cliente; `owner-merchant-picker` solo renderiza `OwnerAccess`, que es de cliente; `segmented-control` envuelve Radix Tabs.
- **El indicador "150 de 168 con `use client`" mide mal:** las pantallas con sesión tienen que ser de cliente (el access token vive en memoria, ADR 0004). Lo que cuenta es que las páginas sean Server Components: 36 de 37 `page`/`layout` lo son.
- **Solo 2 pantallas piden datos en el servidor** (`/` y `/comercios/[slug]`). Las otras páginas `async` solo leen `params`: no se las presenta como pedidos de datos.
- **Los formularios con sesión no pasan a Server Actions acá:** el servidor de Next no tiene el access token. Cambiarlo es una decisión de arquitectura con su propio ADR (plan B, fuera de alcance).

## Fases

1. **Medición.** Conteo de `page`/`layout` de cliente, páginas `async`, componentes con `'use client'` y archivos `'use server'`, y verificación de que cada archivo citado existe.
2. **Documentos.** `apps/web/README.md` (viñeta corregida y sección nueva con tabla), `README.md` (referencia en "Estado"), `docs/adr/0013-nextjs-frontend.md` (lo reemplazado por el ADR 0014, tachado) y `CHANGELOG.md`.
3. **Cierre.** `npm run lint` y `npm run agents:check`.

## Aceptación

- Ningún documento afirma que el servidor no trae datos ni que no hay Server Actions.
- Los números del README coinciden con una nueva medición.
- Cada archivo o ruta citada existe.

## Fuera de alcance

Pasar los formularios con sesión (reseñas, perfil, panel) a Server Actions: depende de decidir si el access token pasa por el servidor de Next.
