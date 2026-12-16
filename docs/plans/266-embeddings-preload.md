# Plan: precarga del modelo de embeddings y reconciliación de pendientes al arrancar

Fecha: 2026-12-15 · Issue: #266 (Spec 13, #26) · Rama: `feat/266-precarga-de-embeddings` · Estado: implementado, evaluado y corregido; falta el PR

## Contexto

`passageEmbedder` cargaba el modelo recién en el primer uso. En Render, tras un arranque o un despertar, la primera pregunta al asistente pagaba esa carga y podía terminar en timeout (pasó en `cartio-dev`). Además, lo que quedaba con embedding `NULL` (el seed, las tareas de la cola en memoria perdidas en un reinicio, las que fallaron) solo se completaba corriendo el backfill a mano.

## Fases

- [x] **1 · Modelo y cola** (`assistant-embeddings.ts`): `preload()` comparte la carga con el primer uso y, si falla, no la guarda (el próximo uso reintenta). La cola suma `whenIdle()`, que se resuelve cuando no hay tareas pendientes ni corriendo, también si la última falla.
- [x] **2 · Reconciliación** (`assistant-embeddings-reconcile.ts`): recorre cada entidad por keyset sobre `id`, en tandas de 25; encola con las mismas claves que la web; espera `whenIdle()` entre tandas; se detiene si se aborta la señal. Recibe funciones, no repositorios: el cableado vive en `server.ts`.
- [x] **3 · Repositorios:** `listMenuItemsMissingEmbeddings` y `listReviewsMissingEmbeddings` aceptan un `afterId` opcional; el backfill sigue igual.
- [x] **4 · Arranque y config:** `server.ts` lanza `preloadEmbeddings()` sin `await` dentro de `listen`; un fallo se registra y no tumba el proceso. `EMBEDDINGS_PRELOAD` (`true` por defecto) se valida en `env.ts` y figura en `.env.example`.
- [x] **4b · Correcciones de `/evaluate`:** la clave de la cola de platos salía sin el id y se pisaban entre sí; ahora el servicio de menú expone `enqueueEmbedding` y es la única forma de encolar un plato. El arranque se extrajo a `assistant-embeddings-startup.ts` (con dependencias inyectadas) y `listMissingIds` usa el mismo orden de argumentos que los repositorios (`limit, afterId`).
- [x] **5 · Docs:** `docs/sad.md`, ADR 0006, `docs/deployment.md` y `CHANGELOG.md`.

## Tests

- `assistant-embeddings.test.ts`: `preload` carga una vez y comparte la carga; si falla, el primer uso reintenta; `whenIdle` con la cola vacía, después de la última tarea y con una tarea que falla.
- `assistant-embeddings-reconcile.test.ts` (nuevo): tandas por keyset, espera entre tandas, cola llena, sin pendientes y corte por señal.
- `assistant-embeddings-startup.test.ts` (nuevo): orden precarga → reconciliación, flag desactivado, fallo de la precarga sin reconciliar y fallo de la reconciliación, sin rechazar nunca.
- `menu.service.test.ts`: `enqueueEmbedding` usa una clave por plato y devuelve `false` si no se pudo encolar.
- Casos borde de la reconciliación (tanda exacta, listado o encolado que fallan, señal ya abortada) y una corrida con la cola real y `maxPending` chico.
- Integración (`menu.test.ts`, `public-reviews.test.ts`): `afterId` por keyset, en orden, con el límite y sin las reseñas borradas.
- `env.test.ts`: `EMBEDDINGS_PRELOAD` por defecto, `false`, vacío y un valor inválido sin exponerlo.

## Verificación

- [x] `npm run test:api:unit` (595), `npm run typecheck -w apps/api`, `npm run lint:changed`.
- [x] `/evaluate` con sus hallazgos corregidos, lint completo, typecheck y `npm run test:api:unit` (606).
- [ ] `npm test -w apps/api` con Testcontainers (necesita Docker): incluye los dos tests de integración nuevos de `afterId`, que todavía no se corrieron.
- [ ] Local con la base del seed (embeddings en `NULL`): los logs muestran `API escuchando`, `assistant.embeddings_preloaded` y `assistant.embedding_reconcile_completed`; `/api/health` responde durante la carga; con `EMBEDDINGS_PRELOAD=false` no aparece nada de eso.
- [ ] En `cartio-dev` tras el deploy manual en Render: memoria en Metrics por debajo de 512 MB (referencia: ~436 MB) y la primera pregunta sin la demora de la carga.

## Fuera de alcance

- Cambiar de modelo o mover los embeddings a un servicio externo.
- Persistir la cola (outbox).
- Correr el backfill en `cartio-prod`: es aparte y con confirmación.
