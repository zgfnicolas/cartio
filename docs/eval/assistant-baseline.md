# Línea de base del asistente (#330, cierre del spec 19)

Medidas del asistente con el eval de cobertura (`npm run eval:coverage -w apps/api`). Primero el **después** (cierre del spec 19, 2026-12-24) y abajo el **antes** (#330, 2026-12-20), contra el que se compara.

## Después: cierre del spec 19 (2026-12-24)

| Dato | Valor |
|---|---|
| Asistente | El de producción (agente con AI SDK, comprensión de la consulta, primer paso determinista, relajación y respuesta del servidor), sin `EVAL_RUNNER` |
| Modelo | `openai/gpt-oss-120b` (respaldo `openai/gpt-oss-20b`) en Groq, capa gratuita |
| Subconjunto | `smoke`: las mismas 37 preguntas que el "antes" |
| Corridas | `spec19-smoke` (14), `spec19-smoke-fix` (7), `spec19-ca01` (1) y `spec19-smoke-2` (23). Por pregunta vale la última corrida, después de #360 a #364 |
| Costo | 246.718 tokens en total, **6.668 por pregunta**, 1,9 llamadas al modelo de promedio, 0 errores del proveedor |

| Métrica | Antes (#330) | Después |
|---|---|---|
| Respuesta correcta | 35 % (de 34) | **78 %** (29 de 37) |
| El asistente ve el dato (`supportedToday`) | 50 % | **92 %** (24 de 26) |
| No ve el dato | 0 % | 45 % (5 de 11) |
| Restricciones duras (de las que recomendaron) | 100 % | 92 % (24 de 26: fallan ml01 y sd01, datos que no ve) |
| hit@3 (orden pedido) | 75 % | 75 % (3 de 4) |
| Abstención correcta | 100 % | 100 % (2 de 2) |
| Repreguntas: precisión / recall | 8 % / 100 % | 40 % / 100 % |
| Repreguntas cuando no hacía falta | 12 de 34 | 3 de 37 |
| Relajaciones falsas | — | 1 |
| Tiempo total p50 / p90 | 1,5 s / 3,2 s | 1,9 s / 3,9 s |

**Respuesta del servidor (#360):** en 15 de las 37 preguntas el modelo respondió `answerable=false` con resultados válidos delante y la respuesta la armó el servidor con esos resultados (RN-30). El modelo sigue absteniéndose de más; el servidor lo cubre.

**Caché de planes (`npm run eval:plan-cache -w apps/api`, modelo local, sin clave):** umbral 0,935. Acepta 0 de 18 pares opuestos y 0 de 4 de temas distintos, y 6 de 12 equivalentes, justo en el piso (≥ 6). Pasa.

### Fallas que quedan

| Pregunta | Qué pide | Por qué falla | Ve el dato |
|---|---|---|---|
| nv01 | "algo nuevo" | La comprensión no traduce "nuevo" a `isNew` y repregunta por pedido vago. Se arregla con un sinónimo | Sí |
| mi01 | "¿A qué hora cierra Heladería Costanera?" | Trae la ficha (`get_merchant_details`) pero el modelo se abstiene. La expectativa del eval (una tarjeta) sigue en revisión | Sí |
| tg01 | "donde te atiendan con amabilidad" | El plan solo trae una preferencia blanda (buena atención): sin criterio duro el servidor no responde y el modelo se abstiene | No |
| ml01 | "para desayunar" | Recomienda, pero las tarjetas no cumplen el momento pedido | No |
| wt01 | "que atiendan rápido" | Igual que tg01: "rápido" se planifica como preferencia de buena atención, no como espera máxima | No |
| sd01 | "menos de $8.000 por persona" | Recomienda, pero las tarjetas no cumplen el gasto por persona | No |
| rw01 | "una recompensa de 5 sellos o menos" | Toma "5" como monto dudoso y repregunta | No |
| pl01 | "algo en la costanera" | Repregunta entre Costanera Norte y Sur (dos lugares reales) | No |

### Qué corrigió la medición (#360 a #364)
- `sort` y `soft` como objeto: Groq rechazaba la llamada con un 400 (#361).
- Respuesta del servidor cuando el modelo se abstiene con resultados válidos (#362).
- Búsquedas solo por filtros, sinónimos en plural, "restaurante" y "café" como tipo, exclusiones como criterio y reintentos ante el límite por minuto (#363).
- La comprensión validaba con el vocabulario recortado del prompt y descartaba categorías y todos los lugares (#364).

La corrida completa (278 preguntas, unos 1,85 millones de tokens a 6.668 por pregunta) no se hizo: con la capa gratuita son más de 9 días de cuota. Esta línea de base es la del `smoke`.

## Antes: asistente previo al spec 19 (#330)

Medida del asistente previo (bucle propio sobre Groq, sin AI SDK). Es el "antes" contra el que se comparan los tickets del spec 19 (#321 a #334).

### Corrida

| Dato | Valor |
|---|---|
| Fecha | 2026-12-20 |
| Modelo | `openai/gpt-oss-120b` (respaldo `openai/gpt-oss-20b`) en Groq, capa gratuita |
| Subconjunto | `smoke`: 37 de las 278 preguntas, al menos una por dimensión |
| "Ahora" | domingo 2026-12-13 15:00 (Argentina) |
| Duración y costo | 16 minutos, 85.492 tokens (2.514 por pregunta), 0 errores del proveedor |

La corrida completa (278 preguntas; las 7 de `personal`, #334, y las de #327 a #333 se miden al cierre del spec) son unos 630.000 tokens, no los 1,5 millones que se estimaron al planificar: con unos 200.000 por día de la capa gratuita, entra en 4 días por tandas con `EVAL_ONLY`. Esa cuenta es del bucle anterior.

**Costo con el agente del spec 19:** la prueba técnica de #321 (`EVAL_RUNNER=ai-sdk`) gastó unos 18.000 tokens por pregunta. El asistente de producción, con primer paso determinista, gasta 6.668 (ver arriba): una cuenta gratuita de Groq (200.000 tokens por día, ventana móvil de 24 h) alcanza para unas 30 preguntas.

### Resultado total (34 preguntas)

| Métrica | Valor |
|---|---|
| Respuesta correcta | 35 % |
| Restricciones duras (toda tarjeta devuelta cumple) | 100 % (de las que recomendaron) |
| hit@3 (orden pedido) | 75 % |
| Abstención correcta | 100 % |
| Repreguntas: precisión / recall | 8 % / 100 % |
| Repreguntas cuando no hacía falta | 12 de 34 |
| Llamadas al modelo (prom.) | 1,9 |
| Tiempo total p50 / p90 | 1,5 s / 3,2 s |

| Grupo | Preguntas | Correctas | Falsas repreguntas |
|---|---|---|---|
| El asistente ve el dato (`supportedToday`) | 24 | 50 % | 4 |
| No ve el dato | 10 | 0 % | 8 |

Con una o dos preguntas por dimensión, **el porcentaje por dimensión no significa nada**: solo sirve el total y los patrones de abajo. La tabla por dimensión completa sale con la corrida completa.

### Qué enseña

1. **Cuando recomienda, no se equivoca (100 % de restricciones), pero recomienda poco.** De 34, 21 terminaron en abstención o repregunta donde se esperaba una recomendación.
2. **Repregunta el tipo de comercio casi por reflejo.** 12 de 34 preguntas llevaron una repregunta de "¿qué tipo de lugar?" sin necesitarla ("algo abierto ahora", "para desayunar", "algo nuevo", "para una cita", "algo vegano"). Las opciones de cierre del plan se disparan cuando la consulta no trae tipo, aunque haya cómo responder.
3. **Los datos que no ve, los ignora o los trata como pregunta sin respuesta.** Dieta, ocasión, momento, espera, gasto, recompensas, novedad, popularidad y lugares: 10 de 10 sin acierto; 8 terminaron en repregunta de tipo y 2 en abstención.
4. **Busca bien pero se abstiene igual.** En 7 preguntas la herramienta devolvió comercios y el modelo respondió `answerable=false` sin recomendar (wifi, transferencia, buena atención, "un café cerca mío", entrega a domicilio). Es el comportamiento que #331 (especificación de búsqueda) y #326 (ranking del servidor) tienen que corregir. **Mitigado en #360:** si el modelo se abstiene y la búsqueda del servidor trajo resultados que cumplen, el servidor muestra hasta 3 (RN-30).
5. **Redondea mal los números del usuario.** "Puntaje de 4,5 o más" se planificó como `minScore: 5` y devolvió 4 restaurantes que no cumplen lo pedido.
6. **Preguntas sobre un comercio puntual.** "¿A qué hora cierra Heladería Costanera?" encontró el comercio y llamó `get_merchant`, pero terminó en abstención. Hay que revisar si la expectativa del eval (una tarjeta) es la correcta para estas preguntas o si el asistente tiene que contestar con texto.
7. **Lo que anda:** precio, tipo, "el más barato", lunfardo básico, preguntas heredadas y continuaciones simples, además de abstenerse ante lo fuera de tema y la inyección.

### Límites de esta medición

- Es el `smoke`: unas 34 preguntas con una corrida, y el modelo no es determinista. No hay pisos de regresión: se compara contra esta tabla.
- La expectativa de `mi01` (tarjeta) y de `c10` (pizza por menos de $5.000, abstención en el eval anterior) está en revisión.
- Los lugares con nombre usan puntos fijos del eval hasta #325.

## Cómo repetirla

```powershell
cd <raíz del repositorio>
$env:LLM_API_KEY = Read-Host "Clave de Groq"
$env:EVAL_SUBSET = "smoke"   # sin esta variable corre las 278
npm run eval:coverage -w apps/api
Remove-Item Env:LLM_API_KEY
```

Sin `EVAL_RUNNER`, el eval corre **el asistente de producción**: el mismo `createAssistantLoopService` de la API, con comprensión de la consulta, primer paso determinista, repreguntas, relajación y la clave en `LLM_API_KEY`. Es el que se usa para medir el producto.

Prueba técnica de AI SDK (#321), para comparar modelos y proveedores:

- `EVAL_RUNNER=ai-sdk` corre `ai-sdk-runner.ts`: `generateText` directo con las herramientas, sin comprensión, sin repreguntas ni relajación y sin la cadena de proveedores. No mide el producto (en la corrida del 2026-12-23 dio 0 % de repreguntas y de relajación por construcción).
- `EVAL_PROVIDER` elige el proveedor (`groq` por defecto u `openrouter`) y `EVAL_MODEL`, el modelo.
- La clave sale de `GROQ_API_KEY` o `LLM_API_KEY` (Groq) y de `OPENROUTER_API_KEY` (OpenRouter). Limpiá `EVAL_MODEL` y `EVAL_ONLY` entre corridas con otro proveedor.
- `EVAL_MAX_RETRIES` (0 a 6) deja que el SDK espere el `retry-after` de un 429 en el runner prototipo (`EVAL_RUNNER=ai-sdk`); por defecto no reintenta.
- El runner de producción reintenta un 429 hasta 5 veces: la primera espera el `retry-after` y, desde la segunda, al menos 60 s, para que se renueve la ventana por minuto. Un `retry-after` de más de 120 s es la cuota diaria y corta la corrida (#360).
- `EVAL_ONLY` (ids o dimensiones separadas por coma), `EVAL_PAUSE_MS`, `EVAL_TPM` y `EVAL_LABEL` valen igual que con el asistente actual.

Los resultados quedan en `apps/api/.eval-results/` (ignorado por git).
