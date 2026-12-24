# Plan #334 · Herramientas personales del agente: favoritos, sellos y recompensas

Spec 19 (`#320`), ticket 19.14, etiqueta `recortable`. Rama `feat/334-herramientas-personales` desde `develop`. Reglas: RN-06, RN-30 (y RN-24, RN-42, RN-44 que se tocan de costado).

## Estado de las dependencias (al 2026-12-23)
- `#332` (herramientas y ranking) está mergeado en `develop`: las 9 herramientas, `querySpecToToolCall`, el ejecutor con `AssistantToolContext` y la evidencia por herramienta en `assistant-response.service.ts`.
- `#328` también está mergeado: la memoria no cambia en este ticket.

## Qué entrega
El agente responde sobre los datos del propio cliente:
- "¿dónde me falta poco para una recompensa?" y "¿qué sellos se me vencen?" → `my_stamps`;
- "mis favoritos abiertos ahora" → `my_favorites`;
- "algo vegano en mis favoritos" → la búsqueda de siempre, acotada a los comercios del cliente (`scope: 'mine'`).

## Lo que ya existe y se reutiliza
- **Favoritos:** `merchants-favorites.repository.ts` (`listActiveByCustomer`, ya excluye comercios desactivados, RN-24).
- **Cartones:** `redemptions-cards.repository.ts` y `availableStampAt` (`redemptions-balance.repository.ts`) calculan el saldo de RN-06: no canjeados, no vencidos, de visitas no anuladas. Hoy da el saldo y el próximo vencimiento, no cuántos vencen en 30 días.
- **Ejecutor:** `createAssistantTools(...).execute(name, args, context)`. Hoy `context` solo lleva `location` (`assistant-loop.tools.ts:196`). El bucle no recibe el id del cliente.
- **Presentación:** el servidor descarta el `message` del modelo (RN-30) y arma la tarjeta con datos de las herramientas. Para que "te faltan 2 sellos" se vea, el dato tiene que viajar en la tarjeta.

## Decisiones
1. **El id del cliente sale de la sesión, nunca del modelo.**
   - `AssistantToolContext` suma `customerId`. Lo pone `assistant.service.ts` (que ya lo tiene de la sesión) → `loop.run` → ejecutor.
   - Los esquemas de `my_favorites` y `my_stamps` son `strictObject` **sin** campo de cliente: un `customerId` en los argumentos hace fallar la validación (`invalid_arguments`) y nunca llega al servicio. Test explícito con un id ajeno en los argumentos.
   - Sin `customerId` en el contexto (eval, tests), las herramientas personales responden `personal_data_unavailable` y no consultan.
2. **Dos herramientas nuevas de solo lectura** (`ASSISTANT_TOOL_NAMES` en shared pasa de 9 a 11):
   - **`my_favorites`** `{ openNow?, types?, limit }`: comercios favoritos activos del cliente, con el mismo resultado que `search_merchants` (`AssistantMerchantResult`) para que la evidencia y las tarjetas no cambien.
   - **`my_stamps`** `{ merchantId?, expiringWithinDays? (1..60, default 30), limit }`: por comercio activo, `balance`, `nextExpirationAt`, `expiringSoon` (sellos vigentes que vencen dentro del plazo, RN-06) y cada recompensa activa con `stampsNeeded`. Ordenado por menos sellos faltantes y después por vencimiento más cercano. Solo comercios activos (RN-24: el asistente no muestra desactivados, aunque el cartón siga en la web).
   - Ningún resultado trae datos de otras personas ni del personal del comercio: solo perfil público del comercio, recompensas y los números del propio cliente.
3. **Límites de módulo (ADR 0008):** cada dato sale de su módulo por servicio.
   - `merchants`: `merchants-favorites.service.ts` suma `listActiveMerchantIds(customerId)` (solo ids de favoritos activos). Se resolvió en el servicio de favoritos, que es el dueño del dato, y la búsqueda de comercios los recibe como `eligibleMerchantIds`, que ya existía.
   - `redemptions`: `redemptions-assistant.service.ts` suma `listCustomerStampCards(customerId, at, withinDays)`, con una consulta nueva en `redemptions-assistant.repository.ts` que reutiliza `availableStampAt` y cuenta `expires_at <= at + withinDays`.
   - `assistant-search.service.ts` los compone, como ya hace con `find_rewards`.
4. **`scope: 'mine'` en la especificación de búsqueda.**
   - `assistantQuerySpecSchema.hard` suma `scope: 'all' | 'mine'` (opcional, `all` por defecto). "Mis comercios" = **favoritos activos ∪ comercios activos donde tiene sellos vigentes**: es lo que una persona entiende por "mis lugares", y cubre a quien no marca favoritos.
   - `search_dishes` y `search_merchants` suman `scope` (no ids): con `mine`, el ejecutor resuelve los ids con el `customerId` del contexto y los pasa como filtro interno `onlyMerchantIds` (SQL `IN`). El modelo nunca manda ids de "sus" comercios.
   - `querySpecToToolCall`: `target: 'reward'` + `mine` → `my_stamps`; `target: 'merchant'` + `mine` sin otros filtros de búsqueda → `my_favorites`; cualquier otro con `mine` → la herramienta de siempre con `scope: 'mine'`.
   - La relajación (`#333`) **nunca** saca `scope` (como las entidades nombradas): relajarlo mostraría comercios que no son del cliente.
   - El prompt de comprensión explica cuándo es `mine` ("mis favoritos", "donde tengo sellos", "mis lugares"). El caché de planes puede guardar la especificación: no lleva ids y se resuelve en vivo con la sesión.
5. **Tarjeta con el progreso de sellos (contrato aditivo).** `assistantRecommendationSignalsSchema` suma `stampProgress { balance, rewardName, stampsNeeded, expiringSoon }` (opcional). `my_stamps` lo agrega a la evidencia del comercio; la web lo muestra en la explicación de la tarjeta ("Tenés 6 sellos: te faltan 2 para Café gratis · 3 vencen en los próximos 30 días"). Despliegue: **primero `apps/web`, después `apps/api`**. Sin cambios de base.
6. **Sin datos propios.** Si `mine` no tiene comercios (ni favoritos ni sellos), la búsqueda no corre y la respuesta es una abstención con un mensaje fijo del servidor: "Todavía no tenés comercios favoritos ni sellos en Cartio." Sin campo nuevo en el contrato.
7. **Privacidad (RN-42, RN-44).** Si una herramienta personal o `scope: 'mine'` se usó en la consulta, las llamadas siguientes al modelo excluyen proveedores que entrenan con los datos (`allowTrainingProviders` pasa a evaluarse por llamada). Los logs registran el nombre de la herramienta y la cantidad de resultados, nunca saldos ni comercios.
8. **RN-30 actualizada:** el asistente puede usar datos del propio cliente (favoritos, sellos y recompensas), con el id de la sesión y nunca de otra persona.

## Fases
0. **Contrato compartido (`packages/shared`) (hecha).** `my_favorites` y `my_stamps` en `ASSISTANT_TOOL_NAMES`, `scope` en `querySpecHardSchema`, `stampProgress` en las señales. Tests de esquema. Los textos de las dos herramientas en `assistant-turns.ts` (web) se adelantaron a esta fase porque el tipo `Record<AssistantToolName, string>` no compilaba sin ellos.
1. **Datos por módulo (`merchants`, `redemptions`) (hecha).** Servicio y repositorio de favoritos y cartones para el asistente, con tests unitarios y de integración: saldo de RN-06 (canjeados, vencidos y anulados no cuentan), `expiringSoon` en el borde de 30 días, comercios desactivados afuera, nunca datos de otro cliente.
2. **Herramientas y ejecutor (`assistant-tools.ts`, `assistant-search.service.ts`) (hecha).** Esquemas, `customerId` en el contexto, `scope: 'mine'` con `restrictToMerchantIds` (el ejecutor lo resuelve con la sesión y se cruza con los demás filtros), `personal_data_unavailable`. `my_stamps` queda sin tarjeta hasta la fase 4. Tests: un `customerId` en los argumentos se rechaza; sin sesión no consulta; con `mine` solo salen comercios del cliente.
3. **Bucle y comprensión (`assistant-loop.*`, `assistant-query-understanding.*`, `assistant-relaxation.rules.ts`, `assistant.service.ts`) (hecha).** Además: error `no_personal_data` del ejecutor, abstención con texto fijo y `reason` nuevo en el contrato SSE (`shared` y tipo de la web). `customerId` de la sesión al bucle, mapeo de `querySpecToToolCall`, prompt, relajación que conserva `scope`, `allowTrainingProviders` por llamada, abstención sin datos propios.
4. **Presentación y web (hecha).** Evidencia de `my_favorites` y `my_stamps` en `assistant-response.service.ts` (con `stampProgress` y el motivo `reward`), y la línea de la tarjeta en `apps/web/src/lib/assistant/assistant-explanation.ts`. Tests de la tarjeta y de la explicación.
5. **Eval y docs (hecha).** Dimensión `personal` en el eval de cobertura con preguntas sobre el cliente de demo (`DEMO_CUSTOMER`) y un oráculo desde el seed (favoritos, sellos vigentes, vencimientos y recompensas); el arnés pasa el `customerId` del cliente de demo. RN-30 y RN-06 (cómo lo usa el asistente) en `docs/business_rules.md`, `docs/sad.md` (herramientas personales y privacidad), CHANGELOG. La corrida del eval queda para el cierre del spec, como en `#328`.

## Verificación (acotada al ticket)
`npm run build -w @cartio/shared`, `npm run lint:changed`, `npm run typecheck` de `@cartio/shared`, `@cartio/api` y `@cartio/web`, y solo los tests de los módulos tocados (`assistant`, `merchants-assistant`, `redemptions-assistant`, integración de esos repositorios, explicación y panel del asistente en la web). Sin migraciones.

## Riesgos
| Riesgo | Mitigación |
|---|---|
| El modelo intenta pedir datos de otra persona | Sin campo de cliente en los esquemas (`strictObject`), id solo del contexto del servidor, test con id ajeno |
| Datos de actividad del cliente en un proveedor que entrena | `allowTrainingProviders` en `false` desde que se usa una herramienta personal o `mine` |
| La relajación muestra comercios ajenos como "tuyos" | `scope` fuera del orden de relajación, con test |
| Más herramientas confunden al modelo | Descripciones cortas, y el camino principal lo decide `querySpecToToolCall`, no el modelo |
| El contrato SSE cambia | Campo opcional; desplegar primero la web |

## Fuera de alcance
Escribir datos (sumar favoritos, canjear), historial de visitas y canjes pasados, y comercios desactivados en el asistente.
