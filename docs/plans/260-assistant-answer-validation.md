# Plan: validación de la respuesta final del asistente

Fecha: 2026-12-14 · Issue: #260 · Rama: `fix/260-validacion-respuesta-asistente` · Estado: arreglo verificado contra Groq; falta el PR

## Contexto

Tras #254 y #256 el asistente seguía mostrando "El asistente no está disponible ahora" a veces. Un script con el bucle real contra Groq (`gpt-oss-120b`) y comercios simulados mostró dos causas en "Donde comer el mejor asado y choripanes":

```
#3 json_object max=600 -> 200 tokens=600 {"answerable":true,"message":"","recommendations":[{...,"reviewIds":[],...}]}
   NO VALIDA -> message: Too small: expected string to have >=1 characters
#4 json_object max=300 -> 400 "Failed to validate JSON ..."   (la reparación se queda sin tokens)
```

1. El esquema exigía `message` con al menos un carácter, pero el servidor lo descarta y arma su propio texto: se rechazaba una respuesta buena por un campo que no se usa.
2. `gpt-oss` razona dentro de `max_completion_tokens`: el paso final llegaba a 600/600 y la reparación (300) quedaba cortada, con `400 json_validate_failed`.
3. Ese `400` no se reintentaba con el modelo de respaldo.

## Fase única

- [x] `assistant-answer.schema.ts`: `message` puede venir vacío. Ids y coherencia `answerable`/`recommendations` siguen igual de estrictos.
- [x] `assistant-loop.rules.ts` y `assistant-loop.service.ts`: el paso final y la reparación piden `reasoning_effort: low` (en las rondas de herramientas no: con esfuerzo bajo `gpt-oss-120b` intentaba llamar a una herramienta `json` inexistente y el bucle caía al modelo de respaldo, que respondió peor); el paso final sube de 600 a 800 tokens y la reparación de 300 a 600.
- [x] `assistant-groq.client.ts`: manda `reasoning_effort` y trata `400 json_validate_failed` como transitorio, igual que `tool_use_failed`.
- [x] Tests: `message` vacío válido, `reasoning_effort` en todos los pedidos, tope de la reparación, y la traducción de los dos `400`. Fallaban antes del arreglo.
- [x] `npm run test:api:unit` (575), `npm run typecheck -w apps/api` y `npm run lint:changed` en verde.
- [x] `docs/sad.md` y `CHANGELOG.md`.
- [x] Bucle real contra Groq (clave de `cartio-dev`), 3 preguntas: 3 de 3 sin error, con 3 llamadas cada una y siempre `gpt-oss-120b`; el paso final valida y usa 275–300 de 800 tokens.

## Fuera de alcance

- **Backfill de embeddings** en `cartio-dev` y `cartio-prod`.
- **Límite de Groq:** 10 pedidos por minuto por organización, compartidos entre `cartio-dev` y `cartio-prod`.
- **Logs del proveedor:** registrar el `code` del error de Groq y los reintentos, sin datos del usuario.
- **Producción:** #254, #256 y #260 llegan a `cartio-ar` con la próxima release o un hotfix.
