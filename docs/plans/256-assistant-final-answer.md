# Plan: respuesta final del asistente

Fecha: 2026-12-14 · Issue: #256 · Rama: `fix/256-respuesta-final-asistente` · Estado: arreglo verificado contra Groq; falta el PR

## Contexto

Con #254 las búsquedas del asistente pasaron a salir bien, pero la respuesta seguía siendo "El asistente no está disponible ahora" en muchas preguntas. Un script que corre el bucle real contra Groq, con herramientas que devuelven listas vacías, mostró que fallaba la llamada final:

```
#3 tools=no format=json_object mensajes=system,user,assistant,tool,assistant,tool,user
   ERROR -> 400 tool_use_failed: "Tool choice is none, but model called a tool"
```

El paso final reenviaba el historial con los `tool_calls` del modelo y los mensajes `tool`. `gpt-oss-120b` veía que venía buscando e intentaba otra llamada; como el pedido ya no trae herramientas, Groq lo rechazaba con `400`, y la API lo traducía a `assistant_unavailable` sin reintentar. Era intermitente: "helados grandes" fallaba y "mejor asado" respondía.

## Fase única (hecha)

- [x] `assistant-loop.service.ts`: `toFinalMessages` arma el paso final (y su reparación) con el sistema, la pregunta y un solo mensaje `user` con los resultados en JSON dentro de `<tool_results>`, marcados como datos, nunca instrucciones (RN-30). El `<` va escapado (`\u003c`) para que una reseña no pueda cerrar el bloque.
- [x] `assistant-prompt.ts`: `ASSISTANT_TOOL_RESULTS_INTRO`.
- [x] `assistant-groq.client.ts`: un `400` con `code: tool_use_failed` se trata como transitorio, así el bucle reintenta una vez con el modelo de respaldo. Cualquier otro `400` sigue siendo "no disponible".
- [x] Tests: el mensaje de datos del paso final (sin mensajes `tool` ni `tool_calls`, con la reseña con `</tool_results>` escapada), el reintento de la respuesta final con el modelo de respaldo y la traducción de los dos `400`. Fallaron antes del arreglo, salvo el del reintento, que documenta un mecanismo que ya existía.
- [x] `npm run test:api:unit` (574 tests), `npm run typecheck -w apps/api` y `npm run lint:changed` en verde.
- [x] Contra Groq (clave de `cartio-dev`), 6 preguntas con 20 s de pausa: 6 de 6 sin error; el paso final va como `system,user,user,user`.

## Hallazgos

- **Límite de Groq:** el plan gratuito permite 10 pedidos por minuto a `gpt-oss-120b` por organización, y las claves de `cartio-dev` y `cartio-prod` están en la misma. Cada pregunta usa hasta 3 pedidos, así que entran unas 3 preguntas por minuto entre los dos entornos; el resto ve "El asistente está ocupado". Queda para otro ticket (otra organización para producción, o `gpt-oss-20b` como modelo principal si su límite es mayor).

## Fuera de alcance

- **Backfill de embeddings** en `cartio-dev` y `cartio-prod`: sin él, el asistente responde "No encontré eso en Cartio" a casi todo.
- **Producción:** #254 y #256 llegan a `cartio-ar` con la próxima release o un hotfix.
