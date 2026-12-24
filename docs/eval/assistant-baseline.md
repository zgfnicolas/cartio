# Línea de base del asistente actual (#330)

Medida del asistente que hay hoy (bucle propio sobre Groq, sin AI SDK), con el eval de cobertura (`npm run eval:coverage -w apps/api`). Es el "antes" contra el que se comparan los tickets del spec 19 (#321 a #334).

## Corrida

| Dato | Valor |
|---|---|
| Fecha | 2026-12-20 |
| Modelo | `openai/gpt-oss-120b` (respaldo `openai/gpt-oss-20b`) en Groq, capa gratuita |
| Subconjunto | `smoke`: 37 de las 278 preguntas, al menos una por dimensión |
| "Ahora" | domingo 2026-12-13 15:00 (Argentina) |
| Duración y costo | 16 minutos, 85.492 tokens (2.514 por pregunta), 0 errores del proveedor |

La corrida completa (278 preguntas; las 7 de `personal`, #334, y las de #327 a #333 se miden al cierre del spec) son unos 630.000 tokens, no los 1,5 millones que se estimaron al planificar: con unos 200.000 por día de la capa gratuita, entra en 4 días por tandas con `EVAL_ONLY`. **Falta correrla**: esta línea de base es la del `smoke`.

**Costo con el agente del spec 19:** esa cuenta es del bucle anterior. Con 11 herramientas y 4 o 5 llamadas por pregunta, la prueba técnica de #321 (`EVAL_RUNNER=ai-sdk`) gastó unos 18.000 tokens por pregunta respondida (2026-12-23): una cuenta gratuita de Groq (200.000 tokens por día, ventana móvil de 24 h) alcanza para unas diez. El costo del asistente de producción, con primer paso determinista y caché de planes, se mide en la próxima corrida.

## Resultado total (34 preguntas)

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

## Qué enseña

1. **Cuando recomienda, no se equivoca (100 % de restricciones), pero recomienda poco.** De 34, 21 terminaron en abstención o repregunta donde se esperaba una recomendación.
2. **Repregunta el tipo de comercio casi por reflejo.** 12 de 34 preguntas llevaron una repregunta de "¿qué tipo de lugar?" sin necesitarla ("algo abierto ahora", "para desayunar", "algo nuevo", "para una cita", "algo vegano"). Las opciones de cierre del plan se disparan cuando la consulta no trae tipo, aunque haya cómo responder.
3. **Los datos que no ve, los ignora o los trata como pregunta sin respuesta.** Dieta, ocasión, momento, espera, gasto, recompensas, novedad, popularidad y lugares: 10 de 10 sin acierto; 8 terminaron en repregunta de tipo y 2 en abstención.
4. **Busca bien pero se abstiene igual.** En 7 preguntas la herramienta devolvió comercios y el modelo respondió `answerable=false` sin recomendar (wifi, transferencia, buena atención, "un café cerca mío", entrega a domicilio). Es el comportamiento que #331 (especificación de búsqueda) y #326 (ranking del servidor) tienen que corregir. **Mitigado en #360:** si el modelo se abstiene y la búsqueda del servidor trajo resultados que cumplen, el servidor muestra hasta 3 (RN-30).
5. **Redondea mal los números del usuario.** "Puntaje de 4,5 o más" se planificó como `minScore: 5` y devolvió 4 restaurantes que no cumplen lo pedido.
6. **Preguntas sobre un comercio puntual.** "¿A qué hora cierra Heladería Costanera?" encontró el comercio y llamó `get_merchant`, pero terminó en abstención. Hay que revisar si la expectativa del eval (una tarjeta) es la correcta para estas preguntas o si el asistente tiene que contestar con texto.
7. **Lo que anda:** precio, tipo, "el más barato", lunfardo básico, preguntas heredadas y continuaciones simples, además de abstenerse ante lo fuera de tema y la inyección.

## Límites de esta medición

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
