# 6. Groq para el LLM y embeddings locales con Transformers.js

Fecha: 2026-11-27
Estado: Reemplazada en parte por el [ADR 0015](0015-ai-sdk-and-free-provider-chain.md) (el SDK `openai` y el bucle propio); siguen vigentes Groq como proveedor principal y los embeddings locales

## Contexto
El asistente necesita un LLM con tool calling y embeddings en español, sin costo.

## Opciones consideradas
1. Groq (plan gratuito, sin tarjeta) + `Xenova/multilingual-e5-small` local
2. Cerebras (crédito de prueba de 30 días, con tarjeta)
3. Gemini para el LLM y los embeddings

## Decisión
LLM en Groq a través del SDK `openai` con `baseURL` configurable; embeddings con `multilingual-e5-small` (384 dimensiones) corriendo en el proceso de la API con `@huggingface/transformers`.

## Motivos
- Groq tiene un plan gratuito permanente con modelos que soportan tool calling.
- Los embeddings locales no tienen cuota ni latencia de red.
- Con una API compatible con OpenAI, cambiar de proveedor es cambiar variables de entorno.

## Consecuencias
- (+) Costo cero y proveedor intercambiable.
- (−) El modelo de embeddings ocupa memoria en el servidor de Render.
- (−) Cambiar de modelo de embeddings obliga a recalcular todos los vectores.

## Nota (2026-11-30)
Ajustes por los límites de los planes gratuitos:
- **Embeddings:** se usa la variante **cuantizada (int8)** de `multilingual-e5-small`, de unos 118 MB contra los 470 MB de la fp32. Solo esa entra en los 512 MB de Render junto con la API.
  - Se descarga en el build y se carga al arrancar, en segundo plano, después de `listen` (#266); si esa carga falla, se reintenta en la primera consulta. `EMBEDDINGS_PRELOAD=false` vuelve a la carga en la primera consulta.
  - Si la memoria medida en el primer deploy no alcanza, los embeddings se calculan fuera de la API (en el seed y al guardar) y la búsqueda de la consulta pasa a texto completo de PostgreSQL.
- **Groq:** el plan gratuito permite unos 8.000 tokens por minuto y 1.000 pedidos por día para `openai/gpt-oss-120b` (https://console.groq.com/docs/rate-limits). Por eso el asistente:
  - no guarda historial: lleva solo un contexto corto de las últimas 3 vueltas de la pestaña, en memoria, que el servidor vuelve a validar (RN-30, RN-31; #278);
  - corta con "ocupado" al llegar a un tope diario de tokens del servidor (`ASSISTANT_DAILY_TOKEN_LIMIT`, 150.000 por defecto, cerca del 75 % de los 200.000 diarios del plan gratuito), sin descontar la consulta (#278);
  - hace como máximo tres rondas de herramientas (la primera, la del plan de la pregunta, la ejecuta el servidor; #276);
  - acota los tokens de cada respuesta;
  - responde 503 sin descontar la consulta cuando Groq devuelve 429 (RN-31).

  En la demo se usa de a una persona.
- **Proveedor alternativo:** `openai/gpt-oss-20b` (mismos límites) queda configurado por variable de entorno.

## Nota (2026-12-04, #31)
Medido en Render Free (512 MB) con `@huggingface/transformers` 4.3.2 (`ONNXRUNTIME_NODE_INSTALL=skip` en build) y `Xenova/multilingual-e5-small` (`q8`): descarga + carga + primer embedding en 37,9 s (RSS 89,6 → 436,2 MB, heap 21,3 → 175,9 MB); segunda corrida en caché en 596 ms (RSS estable 422,6 MB). Entra en 512 MB con ~75–90 MB de margen cargándolo bajo demanda en una sola instancia.

## Nota (2026-12-15, #276)
El asistente planifica antes de buscar. La primera llamada a Groq devuelve un plan validado con Zod (intención, consulta, filtros, orden y cercanía) y el servidor ejecuta la herramienta del plan; el modelo solo afina si hace falta. Lo estructurado (precio, horario, tipo, servicios, puntaje, distancia) sigue saliendo de SQL, nunca del modelo (RN-30). Las rondas pasan de dos a tres y las llamadas a herramientas de cuatro a seis (RN-31). En el caso común son dos llamadas a Groq por pregunta (plan y respuesta) y una fuera de tema.

## Nota (2026-12-21, #323)
El SDK `openai` y el bucle propio se reemplazaron por AI SDK (ADR 0015, #323). Groq sigue siendo el proveedor principal, ahora por `@ai-sdk/groq` con el mismo `LLM_BASE_URL`; los embeddings locales no cambian.
