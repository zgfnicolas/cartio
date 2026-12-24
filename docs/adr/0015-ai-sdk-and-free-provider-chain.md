# 15. AI SDK y cadena de proveedores gratuitos

Fecha: 2026-12-20
Estado: Aceptada (#321, spec #320). La decisión de usar AI SDK se toma por memoria y simplicidad; la confiabilidad de los modelos gratuitos en el bucle queda como riesgo medido y criterio de aceptación de #323 (ver "Qué se midió").

## Contexto
El asistente llama a Groq con el SDK `openai` y un bucle propio (ADR 0006). Para el spec #320 hace falta:
- un bucle con herramientas y respuesta estructurada que se pueda cambiar de proveedor sin reescribirlo;
- una cadena de proveedores gratuitos, porque la cuota diaria de uno solo no alcanza (Groq da 100 pedidos por día con `gpt-oss-120b` en nuestra cuenta: unas 50 a 100 preguntas por día con el asistente actual);
- seguir dentro de los 512 MB de Render, con un pico de 470 MB o menos (D10 del plan).

Restricción del curso: solo servicios gratuitos.

## Opciones consideradas
1. **Mantener el SDK `openai` y el bucle propio**, sumando un adaptador por proveedor.
2. **AI SDK de Vercel (`ai` 7)** con un paquete por proveedor.
3. **LangChain o LangGraph.**

## Decisión
**AI SDK (`ai`) con `generateText` y herramientas, sin LangChain ni LangGraph.** Los proveedores se declaran en un **registro de configuración**, no en código por proveedor: cada entrada lleva nombre, paquete o `baseURL` compatible con OpenAI, variable de la clave, modelo por defecto y si necesita tarjeta. Sumar Gemini o Mistral es una entrada más.

Paquetes (versión exacta, política `min-release-age=3`): `ai`, `@ai-sdk/groq`, `@ai-sdk/cerebras`, `@openrouter/ai-sdk-provider` y `@ai-sdk/openai-compatible`.

Reglas de uso, verificadas en la prueba técnica:
- **`maxRetries: 0`.** El reintento y el cambio de proveedor ante un 429 son de la cadena (#324), no del SDK.
- **`stopWhen: isStepCount(n)`** con `n = 6`: generar la respuesta estructurada cuenta como un paso.
- **El esquema que se manda al proveedor es relajado** (sin `min`, `max`, `pattern` ni `format`; `z.toJSONSchema(schema, { io: 'input' })` para que los campos con valor por defecto no sean obligatorios) y **la validación real queda en el ejecutor del servidor** con Zod, como hoy. Motivo: Groq valida los argumentos en su servidor y rechaza toda la llamada con un 400 `tool_use_failed` si un valor rompe una restricción.
- **Respuesta final:** una herramienta `responder` con el JSON de la respuesta (`hasToolCall`), que es lo que se midió con `gpt-oss`. La salida estructurada (`Output.object`) funcionó con Groq y falló con GLM en OpenRouter (`NoObjectGeneratedError`), así que la herramienta es la opción portable. #323 debe aceptar también el texto final como respuesta si el modelo no llama a la herramienta.
- **Espera dentro del bucle:** un 429 por tokens por minuto se espera (`retry-after`) y se sigue en el mismo paso; el cambio de proveedor es solo para la cuota diaria. Para eso #323 usa un reintento acotado y #324 decide el cambio.

### Proveedores (consultados el 2026-12-20; confirmar en cada consola)
| Proveedor | Gratis sin tarjeta | Límite de referencia | Entrena con los datos | Papel |
|---|---|---|---|---|
| Groq | Sí | `gpt-oss-120b`: 30 por minuto, **100 por día (medido)**, 8.000 tokens por minuto, 200.000 por día; `gpt-oss-20b` tiene cupo propio | No (plan gratuito) | Principal |
| OpenRouter `:free` | Sí | 20 por minuto, 50 por día (1.000 con 10 USD comprados alguna vez) | Suele ser que sí | Respaldo de poca capacidad, solo texto anonimizado |
| Cerebras | **No** (tarjeta y 5 USD de crédito por 30 días) | 1.000.000 de tokens por día con el crédito | No | **Apagado y sin medir** (decisión del usuario) |
| Gemini (AI Studio) | Sí | A medir | **Sí** en el plan gratuito | Preparado en el registro, apagado |
| Mistral (Experiment) | Sí, con teléfono | A medir | **Sí** por defecto | Preparado en el registro, apagado |

Consecuencia: **la cadena gratuita real es Groq y OpenRouter.** OpenRouter aporta pedidos de respaldo, no capacidad. Un proveedor que entrena con los datos recibe solo texto anonimizado (#322, RN-42) y nunca un historial ni memorias del cliente.

### Modelo por defecto
**`openai/gpt-oss-120b` en Groq**, el mismo que usa hoy el asistente, con **`openai/gpt-oss-20b` como segundo cupo de Groq** (reserva propia, 10 de 10 preguntas medidas en un día). OpenRouter GLM queda como último respaldo, sin medir. La elección por datos de calidad no se pudo cerrar con la capa gratuita (ver abajo); #323 y #324 la confirman con el `smoke` completo.

### Qué se midió (2026-12-20 y 21)
| Corrida | Resultado |
|---|---|
| Groq `gpt-oss-120b`, 13 preguntas en total | 4 correctas con 100 % de restricciones; el resto, errores del bucle (esquema, `no_answer`) y la cuota diaria |
| Groq `gpt-oss-20b`, 10 preguntas | 4 correctas (40 %), 100 % de restricciones, 5 errores, 6.432 tokens y 2,6 llamadas por pregunta |
| OpenRouter GLM `:free` | Sin medir: 429 del proveedor de arriba |

Los errores no son de comprensión sino del formato de las llamadas (herramienta con nombre roto, `null` en un campo opcional, falta de un campo, no llamar a `responder`). Son reparables en el bucle: #323 debe aceptar `null` en los opcionales, reparar o reintentar la llamada inválida y caer al texto final. Criterio de #323: igualar o superar la línea base del asistente actual en el `smoke` de #330.

## Motivos
- **El bucle ya es de AI SDK:** herramientas, tope de pasos y errores tipados (`APICallError` con `statusCode` y cabeceras de cuota) sin escribirlos a mano.
- **Cambiar de proveedor es configuración**, no código.
- **LangGraph aporta grafos con estado que no hacen falta**, y LangChain es lo más pesado para el presupuesto de memoria.
- **Memoria medida en local:** importar `ai` y los cuatro proveedores suma unos 12 MB de RSS y de 15 a 20 MB de heap; 20 bucles seguidos no muestran crecimiento sostenido. El pico máximo con el modelo de embeddings, las librerías del servidor y AI SDK fue de **469 MB**, pegado al umbral de 470 MB y **sin contar** el pool de conexiones ni las respuestas en vuelo. El umbral no está asegurado.

## Consecuencias
- (+) Un proveedor nuevo es una entrada del registro.
- (+) El cambio ante un límite de cuota queda en un solo lugar (#324).
- (−) **Memoria al límite.** Mitigaciones para #323: importar de forma dinámica solo el proveedor configurado, `EMBEDDINGS_PRELOAD=false` si hace falta, y **medir el servidor real** como criterio de aceptación, porque en la prueba no se midió en Render.
- (−) **Tokens y pedidos por pregunta:** cuando el bucle sale bien usa unos 3.200 a 3.500 tokens y 2 llamadas; cuando se enreda llega a 6 llamadas y 18.000 tokens. Con 100 pedidos por día en `gpt-oss-120b`, el tope real son 20 a 50 preguntas por día por reserva. **[Decidir en #323 si se conserva el paso de plan.]**
- (−) **Errores de formato de los modelos gratuitos** en el bucle (ver "Qué se midió"): se reparan en #323, no se evitan cambiando de SDK.
- (−) El esquema relajado traslada la validación al servidor: un argumento inválido llega a la herramienta y se rechaza ahí.
- (−) Dos dependencias de proveedores que hoy no se usan (Cerebras y el compatible) quedan en el árbol; se pueden sacar si nadie las enciende.
- Este ADR **reemplaza en parte el ADR 0006**: se mantiene Groq como proveedor principal y los embeddings locales, y se reemplaza el SDK `openai` y el bucle propio.

## Nota (2026-12-21, #323)
El bucle del servidor ya usa AI SDK y el SDK `openai` se dio de baja. Lo que se decidió al implementarlo:
- **Dos fases, como antes:** un `generateText` con herramientas y, aparte, la respuesta final sin herramientas con los resultados en un solo mensaje de datos (#256). La herramienta `responder` queda para #324 y #332.
- **El plan y la respuesta usan `Output.json()`** (`json_object`), no `Output.object`: este manda un `json_schema` estricto que exige los campos opcionales. Zod sigue validando, con una reparación. `Output.json()` lanza `NoObjectGeneratedError` si el texto no es JSON y el bucle lo trata como respuesta inválida.
- **El respaldo de modelo y el tope de 8 s por llamada van en un middleware** (`wrapLanguageModel`), porque dentro de un `generateText` de varias rondas no se puede reintentar un paso. Un 429 no cambia de modelo.
- **Las herramientas corren de a una** y `null` en un opcional cuenta como ausente. Las llamadas a una herramienta desconocida o con JSON roto las corta AI SDK; el bucle las registra como `unknown_tool` o `invalid_arguments`.
- **Memoria:** con AI SDK y los cuatro proveedores cargados, el pico local fue de 374 MB (377 MB sin AI SDK; lo marca el modelo de embeddings). El servidor real se mide en Render después del deploy.
