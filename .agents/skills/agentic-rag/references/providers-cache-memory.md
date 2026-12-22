# Proveedores, anonimización, caché y memoria

Cada sección dice qué ticket del spec 19 la construye. Lo que todavía no llegó es el **destino**: verificá en el código antes de apoyarte en una tabla o en una variable de entorno.

## Cadena de proveedores gratuitos (#324, ADR 0015, D3)
**Registro de configuración, no código por proveedor.** `apps/api/test/eval/assistant-coverage/providers.ts` es el modelo que adopta el servidor: cada entrada lleva `id`, cómo se crea el modelo (paquete de AI SDK o `baseURL` compatible con OpenAI), variables de la clave (`keyEnv`), `defaultModel`, `trainsOnData` y `needsCard`. Sumar Gemini o Mistral es una entrada más.

| Proveedor | Gratis sin tarjeta | Límite de referencia (consultado 2026-12-20; confirmar en la consola) | Entrena con los datos | Papel |
|---|---|---|---|---|
| Groq | Sí | `gpt-oss-120b`: 30 por minuto, **100 por día en nuestra cuenta**, 8.000 tokens por minuto, 200.000 por día; `gpt-oss-20b` tiene cupo propio | No (plan gratuito) | Principal |
| OpenRouter `:free` | Sí | 20 por minuto, 50 por día (1.000 con 10 USD comprados alguna vez); los intentos fallidos cuentan | Suele ser que sí | Respaldo de poca capacidad, solo texto anonimizado |
| Cerebras | **No** (tarjeta y crédito de prueba) | — | No | Apagado, sin medir |
| Gemini (AI Studio) | Sí | A medir | **Sí** en el plan gratuito | Preparado, apagado |
| Mistral (Experiment) | Sí, con teléfono | A medir | **Sí** por defecto | Preparado, apagado |

- **Configuración:** `ASSISTANT_PROVIDER_CHAIN` (`proveedor:modelo` en orden), una clave por proveedor y un tope diario de tokens por proveedor, validados con Zod al arrancar. Orden propuesto: Groq `gpt-oss-120b`, Groq `gpt-oss-20b`, OpenRouter `:free`, Gemini Flash, Mistral. El orden final sale del eval.
- **Estado:** `available` → `paused(until)` en la tabla `assistant_provider_state`; el cambio es **por llamada**. Cada llamada registra proveedor, modelo, tokens, latencia y motivo del cambio, **sin texto**.
- **Qué hace cada error (D3):**

| Error | Qué hace |
|---|---|
| 429 por minuto | Pausa corta y sigue |
| 429 por cuota diaria | Pausa el proveedor hasta el reinicio y pasa al siguiente |
| 5xx o timeout | Siguiente proveedor y pausa corta |
| 400 o validación | No cambia de proveedor |

- **Sin ningún proveedor disponible:** 503 y la consulta **no** se descuenta (RN-31).
- **El modelo de cada entrada lo decide el eval (D4):** entra solo si pasa el eval de cobertura. Hasta #324 se midieron Groq `gpt-oss-120b` y `gpt-oss-20b`; OpenRouter GLM no se pudo medir por el límite de su proveedor.
- **Cómo se obtiene el modelo:** `provider.create(apiKey, modelId, baseURL?)` devuelve un `LanguageModel` de AI SDK, que se pasa a `generateText`. El estado y la elección están en un envoltorio propio: AI SDK no tiene un cambio oficial ante un 429.

## Anonimización en capas (#322 ya hecho, RN-42, D5)
Ningún proveedor externo, herramienta ni pantalla pública recibe datos personales. El módulo puro está en `packages/shared/src/redaction` (`redact`, `containsPersonalData`, `REDACTION_VERSION`); **falla cerrado**: ante la duda, tacha.

| Dato | Cuándo | Qué ve cada uno |
|---|---|---|
| Reseña, comentario por plato y respuesta del dueño | Al guardar | Público, herramientas, insights, embeddings y `search_tsv`: la columna `*_redacted`. El original, solo el autor y la moderación |
| Autor de la reseña | Al leer | Nombre abreviado |
| Pregunta al asistente | Al recibirla | Todo el flujo, `assistant_queries`, logs y trazas |
| Memorias (RN-43, #327; las libres de #328 se suman acá) | Antes de guardar | Un candidato con datos personales se descarta; la frase y el valor pasan por `redact` |
| Repregunta escrita por el modelo | Antes de mandarla | Si hay un hallazgo, se usa la cerrada |
| Logs | Siempre | `redact` de pino y `log-redaction.ts` sobre los campos de texto libre |

- Etiquetas: `[email]`, `[teléfono]`, `[enlace]`, `[usuario]`, `[documento]`, `[tarjeta]`, `[dirección]`, `[nombre]`. Los nombres son de **mejor esfuerzo** (lista de nombres comunes más contexto): no se promete recall total.
- `redaction_version` en cada fila y un backfill idempotente al arrancar (`npm run backfill:redaction -w apps/api`).
- **Consecuencia para el agente:** nada que no esté en una columna `*_redacted` llega a una herramienta, a un embedding o a un proveedor. Un test de defensa en profundidad cubre cada herramienta, cada insight y la API pública.
- **Qué proveedor recibe qué:** a uno que entrena con los datos solo le llega texto anonimizado y nunca un historial ni memorias.

## Caché de planes (#326 ya hecho, RN-45, D9)
Regla de negocio vigente: RN-45 (renumerada desde RN-44 porque #324 ocupó ese número).
**Se cachean las especificaciones de búsqueda ya validadas (`assistantPlanSchema`, a actualizar con `#331`), no las respuestas.** Las herramientas siempre buscan con los datos actuales (`near` y horarios se evalúan en vivo), así que un plato que se agotó nunca aparece por la caché.

- **Tabla:** `assistant_plan_cache(question_normalized unique, embedding vector(384), spec jsonb, prompt_version, hits, created_at, last_used_at)`, con índice HNSW (`pgvector-retrieval`).
- **Texto anonimizado:** `question_normalized` y su `embedding` salen de la pregunta ya anonimizada; nunca se guarda texto sin anonimizar y se revalida `containsPersonalData` en lectura/escritura.
- **Búsqueda:** primero la coincidencia exacta del texto normalizado y después la similitud coseno en `pgvector` con umbral calibrado (`0.935`) más una guardia determinista de polaridad y modificadores críticos ("con TACC" y "sin TACC" o "café barato" y "café caro" no pueden compartir plan).
- **Cuándo no se usa:** con contexto o historial de conversación, con memorias aplicadas, con parche (`refine`/`clarificationAnswer`), con repregunta (`clarification`) o `out_of_scope`. Se versiona por `prompt_version` (incluye `REDACTION_VERSION` y el hash del prompt): cambiar el prompt o la anonimización invalida.
- **Limpieza:** en transacción en cada escritura, sin cron (D11); degrada a `miss`/`error` con `assistant.plan_cache_failed` sin cortar la consulta.
- **Qué ahorra:** la llamada de planificación, que es la más cara en tokens.

## Memoria del cliente (#327 y #328, D12, HU-28)
La regla de negocio de la memoria de preferencias es RN-43 (#327); las memorias libres de #328 la extienden.
**Opcional, apagada por defecto, y el cliente controla todo.** Las restricciones de salud (celíaco, alergias) son **datos sensibles** (Ley 25.326): consentimiento explícito, borrado y exportación.

- **Tabla `assistant_memories`:** `kind` (`preference` o `fact`), `key` cerrada, `value`, `polarity`, `source`, `status`, `confidence`, `seen_count`, `embedding` (solo `fact`), `last_used_at` y `expires_at`.
- **Claves alineadas con el vocabulario del catálogo,** para que una preferencia se convierta directo en un filtro o un peso:

| Clave | De dónde salen los valores |
|---|---|
| `diet` | Etiquetas de platos |
| `avoid` | Exclusiones |
| `budget` | Rango o gasto por persona |
| `area` | `places` |
| `likes_type` y `dislikes_type` | Tipos y categorías |
| `occasion_default` | Ocasión |

- **Ciclo:** 1) extraer en la comprensión, con la frase exacta como respaldo; 2) clasificar con reglas; 3) conciliar (agregar, modificar, borrar o nada); 4) refrescar (90, 30 y 14 días, con tope por cliente y puntaje de retención); 5) usar como datos; 6) el cliente ve, edita y borra.
- **Anonimización primero (RN-42):** un candidato con datos personales se descarta antes de guardar.
- **Nunca a un proveedor que entrena con los datos.** A uno que no entrena (Groq) tampoco se manda la frase del cliente: solo la restricción mínima ya convertida en filtro, y el consentimiento tiene que cubrir al proveedor.
- **Memoria aplicada ⇒ sin caché de planes** (la respuesta ya no es la misma para todos).
- Las memorias libres (`fact`, #328) son recortables.

## Trazas externas (#329, D13, recortable)
Opcionales y al final, solo con datos anonimizados y con el consentimiento que corresponda. No se sube la pregunta original ni nada de `*_redacted` que haya fallado el control. Si se descarta el ticket, el resto del spec no cambia.

## Presupuesto de memoria (D10)
- Pico de **470 MB o menos** en Render en cada ticket que sume dependencias.
- Medido en local en el #321 con el modelo de embeddings, las librerías del servidor y AI SDK: pico máximo **469 MB** (AI SDK suma unos 12 MB de RSS y 15 a 20 MB de heap). Pegado al umbral y sin contar el pool de conexiones ni las respuestas en vuelo: el umbral **no está asegurado**.
- Mitigaciones a evaluar en #323: importar de forma dinámica solo el proveedor configurado y `EMBEDDINGS_PRELOAD=false` si hace falta. Se mide el servidor real como criterio de aceptación.
- Los agregados del catálogo son **vistas SQL**: no suman modelos en el proceso.
