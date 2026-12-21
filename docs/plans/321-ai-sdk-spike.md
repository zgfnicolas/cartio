# Plan #321: prueba técnica de AI SDK y proveedores, y ADR 0015

Ticket #321 (19.1 del spec #320). Rama `chore/321-prueba-ai-sdk-proveedores`. PR hacia `develop` con `Closes #321`. Plan general: `docs/plans/2026-12-20_ai-agent.md`.

## Por qué

Antes de migrar el bucle (#323) y armar la cadena de proveedores (#324) hay que medir tres cosas que hoy son supuestos: que AI SDK entra en los 512 MB de Render, qué ofrece de verdad cada proveedor gratuito y qué modelos usan bien las herramientas. El resultado es el ADR 0015. No cambia nada para el usuario ni toca el asistente en producción.

## Decisión del usuario (2026-12-20)

Proveedores a usar: **Groq, Cerebras y OpenRouter**, en su capa gratuita, con el diseño preparado para sumar otros conocidos (Gemini, Mistral) sin tocar código del asistente.

## Verificación de proveedores (2026-12-20)

Datos de documentación oficial cuando se pudo leer; el resto, de resúmenes de terceros que **se confirman en cada consola** antes de escribir el ADR.

| Proveedor | Gratis sin tarjeta | Límites | Pendiente de confirmar |
|---|---|---|---|
| Groq | Sí | `gpt-oss-120b`: 30 por minuto, **100 por día en nuestra cuenta** (la documentación decía 1.000), 8.000 tokens por minuto, 200.000 por día (por organización) | Una guía habla de un recorte a 100 pedidos por modelo desde el 14 de diciembre de 2026: se mira en la consola. |
| OpenRouter (`:free`) | Sí | 20 por minuto; **50 por día** sin créditos comprados, 1.000 con 10 USD comprados alguna vez; los intentos fallidos cuentan | Los modelos gratuitos suelen entrenar con los datos: si se desactiva eso, pueden quedar sin modelos disponibles. |
| Cerebras | **No** | Prueba de 5 USD de crédito, que exige tarjeta y vence a los 30 días; con ese crédito, 5 por minuto y 1.000.000 de tokens por día en `gpt-oss-120b` | Se soporta por configuración y queda **apagado** salvo que el usuario cargue crédito. |
| Gemini (AI Studio) | Sí (Flash) | A medir | Puede usar los datos en el plan gratuito. |
| Mistral | Plan Experiment | A medir | Uso de datos. |

Consecuencia: con el plan gratuito, la cadena real es **Groq y OpenRouter**. OpenRouter aporta 50 pedidos por día de respaldo, no capacidad; Cerebras no suma sin tarjeta. Por eso Gemini y Mistral valen la pena como tercer y cuarto escalón, y por eso la anonimización (#322) es condición para enviar texto a cualquier proveedor que entrene con los datos.

## Diseño para sumar proveedores

Un registro de proveedores en configuración, no código por proveedor: cada entrada declara nombre, paquete o `baseURL` compatible con OpenAI, variable de la clave, modelos, y banderas (`trainsOnData`, `needsCard`, `supportsTools`, `supportsJsonOutput`). Los tres pedidos usan paquetes propios (`@ai-sdk/groq`, `@ai-sdk/cerebras`, `@openrouter/ai-sdk-provider`); cualquier otro con API compatible entra con `@ai-sdk/openai-compatible`, sin dependencia nueva. La cadena y el cambio ante un 429 son de #324; acá solo se prueba que el registro alcanza.

## Dependencias (con aprobación del usuario)

Versiones consultadas en npm el 2026-12-20; todas piden Zod `^4.1.8` (el proyecto usa 4.6.7) y Node 22 o más (se usa 26).

| Paquete | Versión |
|---|---|
| `ai` | 7.1.15 |
| `@ai-sdk/groq` | 4.0.99 |
| `@ai-sdk/cerebras` | 3.0.110 |
| `@openrouter/ai-sdk-provider` | 3.1.0 |
| `@ai-sdk/openai-compatible` | 3.0.109 |

## Fases

1. **AI SDK sin tocar el asistente.** Instalar con versión exacta. Script descartable en `apps/api/scripts/spike/` que corre un bucle con las herramientas reales (`generateText` con `tools` y `stopWhen`, `ToolLoopAgent`, salida estructurada). Se documenta la API.
2. **Memoria.** RSS de la API con los embeddings cargados, antes y después de importar `ai` y los proveedores, medido como en #31 (`docs/deployment.md`). Umbral: pico de 470 MB o menos. En Render se mide si el usuario autoriza un despliegue de prueba; si no, queda medido en local y anotado como límite.
3. **Proveedores.** Tabla anterior completa y verificada en cada consola.
4. **Modelos.** Una corrida del `smoke` del eval de cobertura (#330) por modelo candidato, con un adaptador mínimo, para saber de antemano qué modelos usan bien las herramientas.
5. **ADR 0015** "AI SDK y cadena de proveedores gratuitos", ADR 0006 marcado "Reemplazado en parte por el ADR 0015", CHANGELOG y PR.

Cada fase se revisa antes de seguir.

## Fase 1: API de AI SDK 7 (verificada en el paquete instalado)

Versiones instaladas (la política `min-release-age=3` descartó los parches de los últimos 3 días): `ai` 7.1.13, `@ai-sdk/groq` 4.0.98, `@ai-sdk/cerebras` 3.0.109, `@ai-sdk/openai-compatible` 3.0.108, `@openrouter/ai-sdk-provider` 3.1.0. Piden Zod `^4.1.8` (el proyecto usa 4.6.7) y Node 22 o más. `npm audit` no suma hallazgos: los 10 moderados son de `drizzle-kit` y `testcontainers` y ya estaban.

- **Bucle:** `generateText({ model, system, prompt, tools, stopWhen })`; `ToolLoopAgent` es lo mismo con la configuración encapsulada. Sigue hasta que el modelo responde sin llamar herramientas o se cumple `stopWhen`.
- **Tope de pasos:** `isStepCount(n)` (en la versión 7 `stepCountIs` es un alias viejo). `result.stoppedBy` dice por qué terminó (`model`, `stop-condition`, `tool-without-execute`, `approval`); `finishReason` solo describe la última llamada.
- **Herramientas:** `tool({ description, inputSchema, execute })` con el mismo esquema Zod que usa hoy el servidor. El adaptador envuelve `createAssistantTools().execute`, así que la validación, los límites y los errores cerrados son los de siempre.
- **Respuesta estructurada junto con herramientas:** `output: Output.object({ schema })`. **Generar la respuesta cuenta como un paso**: el tope tiene que dejar lugar (el adaptador usa 6).
- **Reintentos:** `maxRetries` vale 2 por defecto. Hay que ponerlo en 0, porque el cambio de proveedor ante un 429 es de la cadena (#324), no del SDK.
- **Errores del proveedor:** `APICallError` trae `statusCode`, `responseHeaders` (de ahí `retry-after` y las cabeceras de cuota), `isRetryable` y `responseBody`. Con reintentos activos llega envuelto en `RetryError`.
- **Qué falta resolver con las mediciones:** si `Output.object` con un esquema con `.refine` (la coherencia `answerable` y `recommendations`) lo aceptan todos los proveedores; si `ToolLoopAgent` aporta algo sobre `generateText` para nuestro caso.

Código de la prueba: `apps/api/test/eval/assistant-coverage/ai-sdk-runner.ts` (un `AssistantRunner` con AI SDK que reutiliza las herramientas, el prompt y la presentación del servidor) y `providers.ts` (el registro). Se elige con `EVAL_RUNNER=ai-sdk`, `EVAL_PROVIDER` (`groq`, `openrouter`, `cerebras`, `compatible`) y `EVAL_MODEL`. No planifica ni repregunta: mide solo qué tan bien el modelo usa las herramientas.

## Fase 1b: hallazgo de la corrida real con Groq (2026-12-20)

Con `openai/gpt-oss-120b` vía AI SDK, el bucle con herramientas y la respuesta estructurada funcionan (`sp01`, `lg01`, `os01` correctas). Un fallo, no determinista (`pr01`, y antes `lg01`): **Groq valida los argumentos de las herramientas en su servidor** y, si el modelo incumple una restricción del esquema (por ejemplo `query` vacía con `minLength: 2`), rechaza toda la llamada con un 400 `tool_use_failed`. AI SDK propaga ese error y el bucle termina; el asistente actual no lo sufre porque valida él mismo y le devuelve `invalid_arguments` al modelo, que reintenta.

Decisión para #323: al proveedor se le manda el esquema sin restricciones de rango y formato (`relaxJsonSchema`, con test) y la validación real con Zod queda en el ejecutor del servidor, como hoy. Falta comprobar con la corrida por modelo (fase 4) que el 400 desaparece. #324 tiene que tratar `tool_use_failed` como error recuperable de un solo pedido, no como falla del proveedor.

## Fase 2: memoria (medida en local, 2026-12-20)

`apps/api/scripts/spike/measure-memory.mts` carga el modelo de embeddings, hace un embedding y, con `--ai-sdk`, importa `ai` y los 4 proveedores, los instancia y corre 20 bucles con herramientas contra un modelo simulado. `--server-libs` suma Express, Drizzle, pg, pino y `@cartio/shared`. Node 26.15.1, Windows, `multilingual-e5-small` (`q8`). Tres corridas por configuración, en procesos separados.

| Configuración | Pico de RSS (MB) | Heap (MB) |
|---|---|---|
| Solo modelo de embeddings | 405 a 448 | 169 a 172 |
| Modelo + AI SDK y 4 proveedores | 448 a 463 | 186 a 191 |
| Modelo + librerías del servidor | 334 a 455 | 179 a 182 |
| Modelo + librerías del servidor + AI SDK | 434 a 469 | 188 a 192 |

- **AI SDK suma unos 12 MB de RSS al importarse y unos 15 a 20 MB de heap** después de ejecutar bucles; 20 bucles seguidos no muestran crecimiento sostenido (6 MB más).
- **Las librerías del servidor suman unos 28 MB** (de 67 a 95 MB antes de cargar el modelo).
- **La varianza la pone el modelo ONNX**: el mismo código llega a picos de 334 y de 455 MB según cuándo libere memoria. Por eso el umbral se evalúa sobre el pico máximo.
- **Conclusión:** el pico máximo con todo (469 MB) queda en el umbral de 470 MB **sin contar** el pool de conexiones, las respuestas en vuelo ni los datos del asistente, que no están en esta prueba. El umbral no está asegurado. Mitigaciones a evaluar en #323: importar solo el paquete del proveedor configurado (`import()` dinámico en lugar de cargar los cuatro), cargar el modelo bajo demanda con `EMBEDDINGS_PRELOAD=false`, y medir el servidor real con la base.
- **Límite:** no se midió en Render (decisión del usuario: no gastar horas del plan gratuito). La medición real queda como criterio de aceptación de #323.

## Fase 3: proveedores (consulta del 2026-12-20)

Fuentes: documentación oficial cuando se pudo leer, y resúmenes de terceros que coinciden entre sí cuando no. **Nada de esta tabla se toma como definitivo hasta confirmarlo en la consola de cada cuenta**: marcado "consola" donde falta.

| Proveedor | Gratis sin tarjeta | Límites (modelo de referencia) | Herramientas y JSON | Entrena con los datos | Confirmar |
|---|---|---|---|---|---|
| **Groq** | Sí | `gpt-oss-120b`: 30 por minuto, **100 por día en nuestra cuenta** (la documentación decía 1.000), 8.000 tokens por minuto, 200.000 por día; por organización | Sí (la validación de argumentos la hace el servidor: ver fase 1b) | No para el plan gratuito, según su política | Consola: Limits. Una guía menciona un recorte a 100 pedidos por modelo desde el 14/12/2026 |
| **OpenRouter** `:free` | Sí | 20 por minuto; 50 por día, o 1.000 con 10 USD de créditos comprados alguna vez; los intentos fallidos cuentan | Según el modelo | **Según el proveedor del modelo; los gratuitos suelen entrenar.** Desactivarlo puede dejar sin modelos disponibles | Consola: qué modelos `:free` tienen herramientas y su política de datos |
| **Cerebras** | **No** | Crédito de prueba de 5 USD con tarjeta, vence a los 30 días; con él, 5 por minuto y 1.000.000 de tokens por día | Sí | No | Apagado en la cadena; solo se mide si el usuario carga crédito |
| **Gemini** (AI Studio) | Sí | Cifras que no coinciden entre fuentes (por ejemplo 10 por minuto y 250 por día en Flash); las preview son más restrictivas | Sí | **Sí en el plan gratuito, según Google** (el plan pago maneja los datos distinto) | Consola: Rate limits de AI Studio; términos de datos |
| **Mistral** (Experiment) | Sí, con teléfono verificado, sin tarjeta | Unos 1 por segundo y unos 500.000 tokens por minuto (terceros) | Sí | **Sí por defecto en Experiment; se puede desactivar en Admin Console > Privacy** | Consola: límites por modelo y el interruptor de privacidad |

**OpenRouter, modelos gratuitos (listado público, 2026-12-20):** 14 `:free`, y no hay ninguno de `gpt-oss`. Con herramientas y los más grandes: `z-ai/glm-5.3:free`, `nvidia/nemotron-3-ultra-550b-a55b:free` y `google/gemma-4-31b-it:free`. El listado cambia seguido: se vuelve a leer al armar la cadena (#324).

**Qué decide cada dato:**
- Un proveedor que **entrena con los datos** solo recibe texto anonimizado (#322) y nunca un historial con datos del cliente ni sus memorias. Hoy son OpenRouter `:free`, Gemini gratuito y Mistral Experiment (hasta desactivar el interruptor).
- La cuota diaria de Groq (200.000 tokens) alcanza para unas 80 preguntas con el asistente actual. OpenRouter aporta 50 pedidos por día: es respaldo, no capacidad. Con la cadena gratuita completa (Groq, OpenRouter, Gemini, Mistral) se ganan unas cuantas decenas de preguntas por día más, no cientos: alcanza para un portfolio, no para producción real.

## Fase 4: corrida por modelo (cerrada con mediciones parciales, 2026-12-21)

Con los límites del plan gratuito no se pudo completar la matriz del issue. Se midió lo que alcanzó y se dejó escrito lo demás.

| Corrida | Preguntas | Resultado |
|---|---|---|
| Groq `gpt-oss-120b`, salida estructurada, esquema relajado (20-dic) | 9 de 34 | 4 correctas, 100 % de restricciones y hit@3; 5 errores 400 por esquema |
| Groq `gpt-oss-120b`, respuesta por herramienta (21-dic) | 4 de 10, cortada por cuota diaria | 4 errores: 2 `no_answer` (6 pasos sin llamar a `responder`), 1 `invalid_answer`, 1 400 `tool_use_failed` (faltó `query`) |
| Groq `gpt-oss-20b`, respuesta por herramienta (21-dic) | 10 de 10 | 4 correctas (40 %), 100 % de restricciones, hit@3 50 %, 5 errores, 6.432 tokens y 2,6 llamadas por pregunta en promedio |
| OpenRouter `z-ai/glm-5.3:free` | 0 de 10 (el 20-dic 3 con `NoObjectGeneratedError`) | 429 del proveedor de arriba ("temporarily rate-limited upstream", `retry-after` 5 s) en la primera pregunta, tres veces |

**Hallazgos:**
1. **Cuota real de Groq: 100 pedidos por día para `gpt-oss-120b`**, no 1.000 (mensaje "requests per day (RPD): Limit 100"). Con 2 a 6 llamadas por pregunta alcanza para 20 a 50 preguntas por día. `gpt-oss-20b` tiene su propio cupo: corrió 10 preguntas después de agotar el de 120b. Son dos reservas de la misma cuenta.
2. **El límite de 8.000 tokens por minuto se pasa dentro de una sola pregunta** cuando el bucle hace 4 a 6 pasos de unos 2.000 a 4.000 tokens. Hace falta esperar el `retry-after` y seguir en el mismo paso (`EVAL_MAX_RETRIES` en el eval).
3. **Los modelos `gpt-oss` gratuitos fallan seguido en el bucle con herramientas**, por causas distintas: no llaman a `responder` (`no_answer`), mandan una herramienta con nombre mal formado (`responder<|channel|>commentary`), pasan `null` en un campo opcional (`type: null`) o omiten un campo obligatorio (`query`). Groq rechaza esas llamadas con 400 `tool_use_failed`. Cuando el bucle termina bien, es eficiente (2 llamadas, unos 3.200 a 3.500 tokens) y respeta el 100 % de las restricciones.
4. **GLM gratuito de OpenRouter no se pudo medir**: el 20-dic no entregó el objeto con salida estructurada y el 21-dic el proveedor lo limitó.
5. **Cerebras no se midió** (pide tarjeta; decisión del usuario).

**Qué queda sin medir y quién lo mide:** la corrida completa de las 34 preguntas del `smoke` por modelo y la de GLM con `EVAL_ANSWER_MODE=tool`. Se hacen en #323 con el bucle ya migrado y en #324 con la cadena, donde el reintento y el cambio de proveedor están resueltos.

## Aceptación

Los criterios del issue #321: versión de `ai` fijada y compatibilidad comprobada; memoria medida; tabla por proveedor verificada; una corrida por modelo candidato; ADR 0015 escrito y ADR 0006 actualizado.

## Fuera de alcance

Migrar el bucle (#323), la cadena de proveedores y su estado (#324), la anonimización (#322). El script de la prueba no se publica ni entra al build.
