# Plan #277: respuestas explicadas y validación parcial

Spec 17 (#274), ticket 17.4. Rama `feat/277-respuestas-explicadas`. PR hacia `develop` con `Closes #277`.

## Decisiones
- Los motivos y el resumen de criterios viajan como **datos estructurados**: el servidor manda códigos y filtros verificados y la web arma el texto con sus formateadores (`$ 8.500`, `4,6`, `600 m`). No hay texto libre en el SSE (RN-30).
- La medición con Groq sigue el criterio de #276: se implementa sin Groq (cliente falso), se mide por tandas con `EVAL_ONLY` cuando haya cuota y el resultado queda en #103.

## Problema
En `buildAssistantPresentation`, un solo id inválido o repetido descarta toda la respuesta; la tarjeta no dice por qué se recomienda; el usuario no ve con qué criterios se buscó; y `sort: 'distance'` no reordena.

## Diseño
1. **Contrato (`packages/shared/src/assistant.ts`).** `ASSISTANT_HIGHLIGHTS` (`price`, `score`, `reviews`, `open_now`, `distance`, `match`); `highlights` opcional en la tarjeta (hasta 4); `criteria` opcional en el evento `reply` (`assistantSearchCriteriaSchema`: tipo de búsqueda, precios, rangos, puntaje mínimo, tipo, servicios, medios de pago, abierto, momento, cercanía y orden; sin `query` ni `category`, que escribió el modelo). Los campos son opcionales: **desplegar primero la web y después la API**.
2. **API.** La respuesta del modelo elige `reasons` de la lista cerrada. La validación pasa a ser por recomendación: se salta la inválida y quedan las válidas; si no queda ninguna, abstención. `assistant-explanation.rules.ts` (regla pura) deja solo los motivos con un dato verificado detrás (`cardHighlights`) y arma los criterios desde el plan (`planCriteria`). El orden suma `distance`.
3. **Web.** Una línea de resumen arriba de la lista ("Busqué platos de menos de $ 10.000 abiertos ahora") y una línea "Por qué:" en la tarjeta-fila, con funciones puras en `apps/web/src/lib/assistant/assistant-explanation.ts`.
4. **Docs.** RN-30, `sad.md`, `screens.md` y CHANGELOG.

## Fases
1. **Contrato (hecha).** Esquemas, exportaciones y tests en `packages/shared`.
2. **API (hecha).** Respuesta del modelo, prompt, validación parcial, motivos, criterios y orden por distancia.
3. **Web (hecha).** Resumen, línea de motivos y formateadores. `planCriteria` solo informa los filtros que el servidor aplicó.
4. **Cierre (hecha, salvo la medición).** Docs (RN-30, `sad.md`, `screens.md`) y CHANGELOG. Quedan `eval:assistant` por tandas (lo corre el usuario, con su clave) y `/evaluate`.

## Medición (#103)
Con Groq real (`openai/gpt-oss-120b`), `EVAL_ONLY=t01` después de #277:

| Pregunta | Esperado | Resultado | Tarjetas | Total | Llamadas | Reintentos |
|---|---|---|---|---|---|---|
| t01 "donde hay milaneza" | recommend | recommend | 3 | 2,4 s | 2 | 0 |

Es una sola pregunta, así que no reemplaza la medición completa: el resto del set (35 preguntas) queda pendiente en #103 por la cuota diaria de Groq.
