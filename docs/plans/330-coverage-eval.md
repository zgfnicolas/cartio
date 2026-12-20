# Plan #330: eval de cobertura del asistente y línea de base

Ticket #330 (19.3 del spec #320). Rama `test/330-eval-cobertura-asistente`. PR hacia `develop` con `Closes #330`. Plan general: `docs/plans/2026-12-20_ai-agent.md`.

## Por qué

El eval actual (`apps/api/test/eval/assistant.eval.ts`) tiene unas 40 preguntas, compara con expresiones regulares sobre el texto de las tarjetas y solo comprueba precio máximo, abierto ahora, tipo y orden por precio. No puede medir dieta, ocasión, espera, gasto por persona, recompensas ni subpuntajes. Sin una medida mejor no se puede decir si los tickets siguientes del spec 19 hacen al asistente más inteligente.

## Decisión: un oráculo sobre el seed, no expresiones regulares

`generateSeed` (`apps/api/src/db/seed/generate.ts`) es una función pura que devuelve todo el seed en memoria, con ids determinísticos. El oráculo (`apps/api/test/eval/assistant-coverage/oracle.ts`) calcula desde esos datos qué comercios y platos cumplen cada pregunta, reusando las reglas puras del dominio:

- puntaje ajustado y promedio global (RN-15): `adjustedScore` y `globalAverage` de `@cartio/shared`;
- "abierto ahora" y momento pedido (RN-40, RN-41): `isOpenNow` y `resolveOpenAtWeekMinute`.

Así la respuesta esperada no depende de nombres escritos a mano ni del modelo, cada recomendación se verifica por `merchantId` y `menuItemId`, y se puede comprobar sin llamar a ningún proveedor que cada pregunta tiene respuesta posible.

La carpeta se llama `assistant-coverage` y no `coverage` porque el `.gitignore` de la raíz ignora cualquier carpeta `coverage/` (reportes de cobertura de tests).

## Fases

1. **Tipos, oráculo y autoverificación** (hecha). `types.ts` (especificación de cada pregunta), `oracle.ts`, `builders.ts`, las preguntas de precio, ubicación, puntaje, categoría, tipo, dieta, horarios, servicios, pagos, combinadas, negaciones y superlativos, y las 40 preguntas actuales traducidas sin perder ninguna (`questions/legacy.ts`). `oracle.test.ts` corre con `npm run test:unit -w apps/api`, sin red ni Docker.
2. **Dimensiones nuevas.** Aspectos de reseñas, etiquetas de reseñas, ocasión, momento, espera, gasto por persona, recompensas, novedad y popularidad, lugares con nombre, lunfardo y errores de tipeo, ambiguas y continuaciones, hasta 250 preguntas.
3. **Harness y métricas.** Extraer de `assistant.eval.ts` el armado del asistente y los reintentos a `harness.ts`, detrás de una interfaz `AssistantRunner`; `coverage.eval.ts`, `score.ts`, el subconjunto `smoke` y el script `eval:coverage`.
4. **Línea de base.** Corrida real contra el asistente actual, anotada en `docs/eval/assistant-baseline.md`; `docs/sad.md` y `CHANGELOG.md`.

## Hallazgos de la fase 1

- **`c10` ("una pizza por menos de $5.000") es discutible.** El eval anterior lo daba por abstención, pero el seed tiene "Porción de muzzarella" y "Porción de fugazza" a $1.900 y "Prepizza" a $2.250. Se conserva la pregunta con su expectativa original, sin declarar lo imposible, y queda anotada en `questions/legacy.ts`. Se revisa cuando se mida la línea de base.
- **Datos del seed que importan para escribir preguntas:** 30 comercios (6 de cada tipo), 261 platos disponibles, 392 reseñas, 30 comercios con recompensas activas y tres comercios "Nuevo" (sin puntaje). Con "ahora" en domingo a las 15:00, las 6 heladerías están abiertas y ninguno de los 6 comercios de comida rápida.
- **Dieta:** hay etiquetas bien cargadas (vegetariano 122, sin TACC 87, vegano 56, sin lactosa 7, picante 6), pero el asistente actual no filtra por ellas: esas preguntas llevan `supportedToday: false` y la línea de base las informa aparte.

## Aceptación

- Las preguntas se pueden responder con el seed (o se espera abstención) sin llamar a ningún proveedor: `oracle.test.ts`.
- Cada variable del catálogo tiene al menos 5 preguntas.
- Ninguna de las 40 preguntas anteriores se pierde.
- La línea de base del asistente actual está anotada, con las preguntas sin soporte informadas aparte.

## Fuera de alcance

Cambiar el asistente, la especificación de búsqueda (#331) o la cadena de proveedores (#324). Los lugares con nombre (`places`) llegan con #325: las preguntas que los usan se escriben ahora con un punto fijo dentro del propio eval.
