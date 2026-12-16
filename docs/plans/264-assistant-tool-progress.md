# Plan: progreso real del asistente por herramienta y tarjetas que entran de a una

Fecha: 2026-12-15 · Issue: #264 (Spec 13, #26) · Rama: `feat/264-progreso-del-asistente` · Estado: implementado, evaluado y corregido; falta el PR

## Contexto

El asistente tarda entre 3 y 10 s y la pantalla mostraba tres fases genéricas (`searching`, `generating`, `validating`). Se quería que la respuesta "se sintiera en streaming", pero transmitir el texto del modelo saltearía la validación de RN-30: el texto que ve la persona lo arma el servidor y el del modelo se descarta. Por eso no se simulan ni se transmiten tokens. En cambio:

1. El servidor informa qué herramienta ejecuta de verdad en cada momento.
2. Al terminar, las tarjetas de la respuesta entran de a una, con una animación corta que se apaga con `prefers-reduced-motion`.

## Fases

- [x] **1 · Contrato (`packages/shared`):** `assistantToolNameSchema` (las cuatro herramientas) y `tool` opcional en `data` del evento `status`, válido solo con `phase: 'searching'`. Un nombre desconocido, `tool` en otra fase o un campo extra se rechazan. Exportado desde el índice.
- [x] **2 · API:** `AssistantProgressHandler` recibe `(phase, detail?: { tool })`. El bucle informa una vez por cada llamada con herramienta conocida que entra en los topes (`MAX_CALLS_PER_ROUND`, `MAX_TOOL_CALLS`), antes de ejecutarla; un nombre inventado por el modelo no se informa. Una ronda sin ninguna herramienta conocida sigue abriendo el stream con `searching` sin `tool`. El controlador escribe `{ phase, tool }` solo si hay herramienta.
- [x] **3 · Web:** el turno pendiente guarda `tool`; un texto por herramienta, con el genérico de `phaseMessages` si no viene (una API vieja). El anuncio `aria-live` usa el mismo texto. Las tarjetas llevan `cartio-card-in` y `--card-index`; la animación (200 ms, 80 ms entre tarjetas) vive en `globals.css` dentro de `@media (prefers-reduced-motion: no-preference)`.
- [x] **4 · Docs:** `docs/sad.md` (SSE), `docs/screens.md` (HU-11) y `CHANGELOG.md`.

## Tests

- `packages/shared/src/assistant.test.ts`: `tool` válido solo en `searching`, rechaza desconocidas, fuera de fase y campos extra.
- `assistant-loop.service.test.ts`: secuencia de progreso con dos rondas (sin la herramienta inventada ni la que excede el tope) y estado genérico con una ronda de herramientas desconocidas.
- `assistant.controller.test.ts`: el frame SSE lleva `tool` en `searching` y no en las demás fases.
- `assistant-stream.test.ts`: el parser entrega `tool` y rechaza una desconocida o fuera de fase.
- `assistant-screen.test.tsx` (nuevo): texto por herramienta que cambia con cada evento, texto genérico sin `tool` y tarjetas escalonadas y accesibles.

## Orden de despliegue

La web valida el SSE con `strictObject`: una web vieja rechaza un `status` con `tool` y muestra error. Primero se despliega la web (Vercel) y después la API (Render, manual en `cartio-dev`). La web nueva acepta eventos con y sin `tool`, así que funciona con una API vieja.

## Verificación

- [x] `npm test -w packages/shared` (80), `npx vitest run src/modules/assistant` en `apps/api` (87) y `src/components/assistant` en `apps/web`.
- [x] `npm run typecheck` en `packages/shared`, `apps/api` y `apps/web`; `npm run lint:changed` y `npm run format:changed`.
- [x] `npm run lint` completo (cambia `packages/shared`), `npm run build`, `npm run test:api:unit` (582) y `/evaluate`, con sus hallazgos medios corregidos (tipo de herramienta único en shared; tests del tope total, de las rondas con herramientas desconocidas y del orden informar-antes-de-ejecutar).
- [ ] `npm test -w apps/api` con Testcontainers (necesita Docker; el cambio no toca la base).
- [ ] A mano en `cartio-dev` tras desplegar web y API: "¿Dónde hay milanesas?" muestra "Buscando platos en los menús…" y las tarjetas entran de a una; con movimiento reducido en el sistema aparecen sin animación; en Network el SSE trae `{"phase":"searching","tool":"search_menu_items"}`.

## Fuera de alcance

- Transmitir texto del modelo o simular tokens.
- Efecto de máquina de escribir sobre la frase fija.
- Precarga del modelo de embeddings y reconciliación de pendientes al arrancar: otro ticket.
