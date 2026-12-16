# Plan: esquema de las herramientas del asistente

Fecha: 2026-12-14 · Issue: #254 · Rama: `fix/254-esquema-herramientas-asistente` · Estado: arreglo verificado contra Groq; falta el PR

## Contexto

El asistente respondía "El asistente no está disponible ahora" (`503 assistant_unavailable`) en prueba y en producción. Los logs de Groq mostraban `400 tool_use_failed`. Al reproducir el pedido con la clave de `cartio-dev` apareció la causa:

```
parameters for tool search_merchants did not match schema: errors: [missing properties: 'openNow', 'near']
failed_generation: {"name": "search_merchants", "arguments": {"limit": 5, "query": "asado", "type": "restaurant"}}
```

`z.toJSONSchema()` usa por defecto el modo *output*, así que los campos con `.default()` salen en `required`. Groq valida los argumentos del modelo contra ese esquema y rechaza la llamada aunque nuestra validación Zod la acepte. La API trata ese `400` como proveedor no disponible: no reintenta ni pasa al modelo de respaldo.

## Fase única (hecha)

- [x] Test en `assistant-loop.service.test.ts`: el esquema enviado solo exige `query` (`search_menu_items`, `search_reviews`) y `merchantId` (`get_merchant`), y la llamada rechazada por Groq se ejecuta con los valores por defecto. Falló antes del arreglo.
- [x] `assistant-loop.service.ts`: `z.toJSONSchema(definition.parameters, { io: 'input' })`.
- [x] `npm run test:api:unit` (571 tests), `npm run typecheck -w apps/api` y `npm run lint:changed` en verde.
- [x] `CHANGELOG.md` › `[Sin publicar]` › Corregido.
- [x] El mismo pedido con el esquema nuevo, contra Groq (clave de `cartio-dev`), responde `200` con `search_merchants {"limit":5,"query":"asado"}`, sin `tool_use_failed`.

## Fuera de alcance

- **Backfill de embeddings** en `cartio-dev` y `cartio-prod`: el seed deja `embedding` en `NULL` y las búsquedas semánticas del asistente filtran `embedding IS NOT NULL`. Sin el backfill, el asistente se va a abstener casi siempre. Requiere permiso (`npm run backfill:embeddings -w apps/api -- --apply`).
- **Logs del proveedor:** `assistant.failed` registra solo `code` y `errorName`; conviene sumar el `code` del error de Groq (`tool_use_failed`) sin datos del usuario.
- **Producción:** el arreglo llega a `cartio-ar` con la próxima release o con un hotfix.
