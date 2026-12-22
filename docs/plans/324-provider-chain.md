# Plan #324: cadena de proveedores gratuitos con cambio automático al agotarse la cuota

Ticket `#324` (sub-issue de `#320`, Spec 19). Rama `feat/324-cadena-proveedores` desde `develop` (worktree `C:/Users/Facundo/dev/feat-324-cadena-proveedores`). PR hacia `develop` con `Closes #324` y `Refs: RN-31, RN-42, RN-44`.

## Bloqueo y estrategia de avance

El ticket `#324` dependía de `#323` (ya mergeado en `develop`), por lo que la cadena de proveedores se diseñó detrás de `AssistantProviderChainService` (`apps/api/src/modules/assistant/`) y se conectó luego al bucle en AI SDK (`createChainLoopModel`):

- **Fases 1, 2 y 3** (tabla `assistant_provider_state`, configuración validada en `env.ts`, registro de proveedores, reglas puras de clasificación de errores, repositorio concurrente en PostgreSQL y servicio de la cadena) se implementan y prueban de forma independiente sobre AI SDK (`LanguageModel`).
- **Fase 4** (cableado al bucle en AI SDK, medición real de memoria ≤ 470 MB y corrida de `eval:assistant` + `eval:coverage` por modelo candidato) se integra apenas `#323` esté mergeado o traído a esta rama.

## Decisiones

1. **Registro declarativo y configuración de proveedores (`assistant-providers.registry.ts` + `assistant-provider-chain.config.ts`):**
   - `assistant-providers.registry.ts` declara `id`, `trainsOnData`, `needsCard` y `createModel(apiKey, model, options?)`, cargando de forma dinámica (`import()`) solo los paquetes AI SDK necesarios para cuidar la memoria en Render (D10 del plan `#320`: pico ≤ 470 MB).
   - `assistant-provider-chain.config.ts` define `keyEnvs`, `dailyTokenLimitEnv`, `defaultCapabilities` (`tools`, `jsonMode`) y rechaza en el arranque proveedores con `needsCard: true` (`cerebras`, ADR 0015 / RNF-07). `maxRetries: 0` vive en `assistant-loop.service.ts` al invocar `generateText`.

2. **Configuración validada con Zod al arrancar (`apps/api/src/config/env.ts`):**
   - `ASSISTANT_PROVIDER_CHAIN`: cadena ordenada `proveedor:modelo` separada por comas (ejemplo: `groq:openai/gpt-oss-120b,groq:openai/gpt-oss-20b,openrouter:z-ai/glm-5.3:free`). Si no se define, deriva un respaldo compatible desde `LLM_MODEL` y `LLM_FALLBACK_MODEL` sobre `groq`.
   - Clave por proveedor (`GROQ_API_KEY` con fallback `LLM_API_KEY`, `OPENROUTER_API_KEY`, `GOOGLE_API_KEY`, `MISTRAL_API_KEY`, `CEREBRAS_API_KEY`). Cualquier entrada cuyo proveedor no tenga clave configurada se saltea al construir la cadena efectiva; en producción se exige al menos un proveedor con clave válida.
   - Tope diario de tokens por proveedor (`GROQ_DAILY_TOKEN_LIMIT`, `OPENROUTER_DAILY_TOKEN_LIMIT`, `GOOGLE_DAILY_TOKEN_LIMIT`, `MISTRAL_DAILY_TOKEN_LIMIT`, `CEREBRAS_DAILY_TOKEN_LIMIT`) con fallback a `ASSISTANT_DAILY_TOKEN_LIMIT` (10.000..100.000.000). Con la cadena activa, `createAssistantQuotaService` delega el corte diario por proveedor a `assistant_provider_state` (`usage_day` UTC) sin bloquear globalmente en `assistant_queries`.

3. **Clasificación de errores y política de pausas (`assistant-provider-chain.rules.ts`, D3):**
   - **`429` por minuto (RPM/TPM):** detectado vía `APICallError.statusCode === 429` y cabeceras `retry-after` / `x-ratelimit-reset-requests` / `x-ratelimit-reset-tokens` o mensaje de ventana por minuto/segundo → pausa corta (duración informada acotada, por defecto 60 s) y pasa a la siguiente entrada de la cadena.
   - **`429` por cuota diaria (RPD/TPD) o `401`/`403`/`404`:** detectado por texto de cuota diaria o reset > 5 min (acotado hasta 48 h) → pausa hasta el reinicio informado o hasta la próxima medianoche UTC (`00:00:00Z`), y pasa a la siguiente entrada (`rate_limit_daily`).
   - **`5xx`, `408`, error de red o timeout:** pausa corta (por defecto 30 s) y pasa a la siguiente entrada (`transient`).
   - **`400`, `422` o error de validación/esquema:** **no cambia de proveedor** (`bad_request`); propaga el error para que el bucle decida reparar o fallar.
   - **Sin ningún proveedor disponible** (todos pausados o en su tope diario de tokens): falla con `provider_chain_exhausted`, mapeado a `503 assistant_server_busy` (`"El asistente llegó a su límite de hoy"`) **sin descontar la consulta** del cliente (`RN-31`).

4. **Persistencia de estado en `assistant_provider_state` (`apps/api/src/db/schema/misc.ts` + migración `0011`):**
   - Clave primaria `providerKey` (`text` PK, formato `<provider>:<model>`, p. ej. `groq:openai/gpt-oss-120b`), para que modelos con cupo independiente dentro del mismo proveedor (`gpt-oss-120b` y `gpt-oss-20b` en Groq) manejen pausas separadas.
   - Columnas: `providerKey`, `pausedUntil` (`timestamptz`), `pauseReason` (`text`), `tokensUsedToday` (`integer`, default `0`, `CHECK >= 0`), `usageDay` (`date`), `updatedAt` (`timestamptz`).
   - Actualizaciones concurrentes atómicas con `INSERT ... ON CONFLICT (provider_key) DO UPDATE` (`GREATEST` en `paused_until` y reseteo de `tokens_used_today` cuando cambia `usage_day`), de modo que las pausas sobreviven a reinicios o caídas en frío de Render y caducan automáticamente cuando `paused_until <= now`. Sin crons (D11).

5. **Cambio por llamada y privacidad (`RN-42`):**
   - `AssistantProviderChainService.executeCall(call, options)` decide por **cada llamada al modelo** (comprensión, paso de herramientas o respuesta final), permitiendo que el plan salga de un proveedor y la respuesta final de otro.
   - Filtra candidatos por capacidades requeridas (`tools` / `jsonMode`) y por política `trainsOnData` (`RN-42`: un proveedor que entrena con los datos nunca recibe historial ni memorias, solo texto anonimizado).
   - Registra logs estructurados con `provider`, `model`, `tokens`, `latencyMs` y `pauseReason` (además de `errorName` en fallos de persistencia), **sin texto libre** (`RN-42`). Para entradas con `jsonMode: false` (como OpenRouter `:free`), `createChainLoopModel` envía `responseFormat: { type: 'text' }` y el bucle valida el JSON con Zod (`parsePlan` / `parseAnswer`).

6. **Nota sobre numeración de regla (`RN-44`):**
   - `docs/business_rules.md` registra la cadena de proveedores como `RN-44` (dejando `RN-43` reservada para memoria y desplazando reglas futuras como caché de planes a `RN-45+`).

## Fases

1. **Base de datos y configuración (`apps/api/src/db/`, `apps/api/src/config/`) (hecha).**
   - Agregar la tabla `assistant_provider_state` en `apps/api/src/db/schema/misc.ts` y actualizar `docs/data_model.md`.
   - Generar la migración `0011_assistant_provider_state.sql` con `npm run db:generate` (tras incorporar `#325` que ocupó `0010`) y verificar `npm run db:check`.
   - Validar con Zod en `apps/api/src/config/env.ts` `ASSISTANT_PROVIDER_CHAIN`, claves por proveedor, capacidades y topes diarios de tokens (con fallback a `ASSISTANT_DAILY_TOKEN_LIMIT` y `LLM_*`).
   - Tests unitarios en `apps/api/src/config/` cubriendo cadenas válidas/inválidas, proveedores sin clave omitidos y topes por proveedor.

2. **Registro, clasificación de errores y repositorio (`apps/api/src/modules/assistant/`) (hecha).**
   - Crear `assistant-providers.registry.ts` con carga dinámica de proveedores AI SDK (`maxRetries: 0`).
   - Crear `assistant-provider-chain.rules.ts` con clasificación pura de errores (`429` por minuto vs cuota diaria, `5xx`/timeout, `400` sin cambio), parseo de `retry-after` / `x-ratelimit-reset-*` y cálculo de medianoche UTC.
   - Crear `assistant-provider-state.repository.ts` para leer el estado de la cadena, registrar pausas atómicas (`ON CONFLICT DO UPDATE`) y acumular tokens diarios.
   - Tests unitarios de reglas y test de integración con Testcontainers del repositorio (pausa que sobrevive a reinicio de instancia, expiración de pausa, reseteo de día y concurrencia).

3. **Servicio de la cadena (`apps/api/src/modules/assistant/`) (hecha).**
   - Crear `assistant-provider-chain.service.ts` con selección por llamada, salto automático tras `429` / `5xx` / timeout, respeto de capacidades y `trainsOnData`, propagación sin cambio ante `400`, acumulación de tokens y `503` sin descontar cuota cuando toda la cadena está agotada o pausada.
   - Tests unitarios cubriendo los escenarios pedidos en `#324`:
     - Groq `429` → OpenRouter responde;
     - todos agotados o pausados → `provider_chain_exhausted` (`503`) sin descontar consulta;
     - `400` o error de validación no cambia de proveedor;
     - la pausa persiste tras recrear el servicio/repositorios y vence al pasar `pausedUntil`;
     - proveedor sin clave configurada se saltea;
     - cambio de proveedor entre llamadas de una misma consulta.

4. **Integración con el bucle AI SDK (`#323`), migración `0011` y cierre (hecha).**
   - Migración `0010` renumerada/regenerada como `0011_assistant_provider_state.sql` sobre `develop` (`db:check` limpio).
   - Cableado `createChainLoopModel` (`assistant-loop.middleware.ts`), `createAssistantLoopService({ providerChain })`, `assistant-loop.errors.ts` (`provider_chain_exhausted`), `assistant.controller.ts` (`503 assistant_server_busy`), `packages/shared/src/assistant.ts` y `server.ts`.
   - Verificación completa: `db:check`, `format:check`, `lint`, `typecheck`, `build`, `packages/shared`, `test:api:unit`, Testcontainers (`assistant-provider-state.test.ts`) y `/evaluate`.
   - **Pendiente tras el deploy en entorno de prueba (`D10`, `D4`):** medir RSS real en Render y correr `eval:assistant` + `eval:coverage` (`EVAL_SUBSET=smoke`) con claves reales (`OPENROUTER_API_KEY`, `GROQ_API_KEY`) antes de activar `openrouter:z-ai/glm-5.3:free` en `ASSISTANT_PROVIDER_CHAIN` de producción.
