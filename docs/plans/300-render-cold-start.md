# Plan #300: arranque en frío de Render

Ticket #300 (spec #298, fase 2 de `docs/plans/2026-12-19_course-feedback.md` (llega con #299)). Rama `fix/300-arranque-en-frio-de-render` desde `develop`. PR hacia `develop` con `Refs: #300` y `Refs: RNF-10`; el cierre del issue espera a confirmar la causa del 502 en Render (fase 4). El ping de la fase 3 es parte del alcance de este ticket (aprobado por el usuario el 2026-12-19).

## Diagnóstico (2026-12-19)

- Con la API dormida, el primer pedido por `cartio-ar.vercel.app` tardó 61 s y `/api/health/ready` devolvió 503.
- Con la API despierta, `/api/health/ready` responde 200 en 0,6 s y `/api/v1/merchants` en 0,4 s.
- La web reintentaba hasta 5 veces o 45 s (`retry.ts`): menos que el arranque en frío, así que quien entraba con la API dormida veía el error.
- Falta confirmar en Render (Events y Metrics) si además hay un pico de memoria al arrancar: el modelo de embeddings se carga al iniciar (#266) y el pico medido fue de 436 MB de 512.

## Fases

1. **Web (hecha).** `maxAttempts` 12 (solo un techo: manda `maxTotalMs`), `maxTotalMs` 90 s y espera máxima de 15 s entre intentos en `apps/web/src/lib/api/retry.ts`; aviso `"Estamos despertando el servidor… Puede tardar cerca de un minuto."`; tests de `retry`, `transport`, `client` y `server-wake-notice` actualizados.
2. **Documentación (hecha).** Arranque en frío y runbook del 502 en `docs/deployment.md`, `apps/web/README.md` y `CHANGELOG.md`.
3. **Ping de mantenimiento (hecha).** `.github/workflows/render-keepalive.yml` llama a `https://cartio-ar.vercel.app/api/health/ready` cada 10 minutos, de 08:00 a 24:00 (Argentina): unas 490 h al mes, para dejar horas a la API de prueba dentro de las 750 compartidas. Corre solo desde `develop` (cuando se mergee #300) y se puede lanzar a mano.
4. **Memoria (pendiente, según Render).** Si Events muestra "Ran out of memory", `EMBEDDINGS_PRELOAD=false` en `cartio-api`. Lo cambia el usuario en Render.

## Fuera de alcance

- Cambiar el plan de Render.
- Pasar el listado a Server Components (ticket #302).
