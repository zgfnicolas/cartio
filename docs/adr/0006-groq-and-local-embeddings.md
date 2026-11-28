# 6. Groq para el LLM y embeddings locales con Transformers.js

Fecha: 2026-11-27
Estado: Aceptada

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
