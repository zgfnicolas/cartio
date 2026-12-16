# Plan #278: conversación, repreguntas, refinamientos y nuevos límites

Spec 17 (#274), ticket 17.5. Depende de #277 (mergeado). Rama `feat/278-conversacion-y-limites`. PR hacia `develop` con `Closes #278`.

## Decisiones
- **Repregunta con dimensiones cerradas.** El plan del modelo puede sumar `clarification` con una dimensión de una lista cerrada (`sort`, `service`, `type`, `moment`, `price_range`) y de 2 a 4 opciones, que son valores de filtros validados con Zod. La web arma la pregunta y las etiquetas (RN-30). Sale en la misma llamada del plan: no suma una llamada a Groq.
- **Refinar.** El pedido lleva `refine: 'cheaper' | 'open_now' | 'near'` y la pregunta original. El servidor vuelve a planificar y aplica el parche por código sobre el plan. Cuenta como una consulta con respuesta.
- **"Cerca mío".** La API acepta `refine: 'near'` (exige `location`, si no 400). El chip de la web se suma en #279, junto con el permiso de ubicación.
- **Tope de tokens por servidor.** `ASSISTANT_DAILY_TOKEN_LIMIT`, con 150.000 por defecto (75 % del tope diario gratuito de Groq).
- La medición con Groq sigue el criterio de #276 y #277: por tandas con `EVAL_ONLY`, parcial si no alcanza la cuota.

## Límites (RN-31)
- 20 consultas con respuesta por día argentino (RN-40). Una repregunta no descuenta.
- Tope técnico de 40 pedidos por día, repreguntas incluidas.
- Como máximo 2 repreguntas seguidas: la tercera vuelta recomienda o se abstiene.
- Siguen "una a la vez" y "3 por minuto".
- La web muestra "Te quedan N consultas hoy" desde 5 restantes (la API lo informa en el evento terminal).
- Tope diario de tokens por servidor: al llegar, "El asistente está ocupado" (503) sin descontar. Es un tope blando: dos clientes en paralelo pueden pasarlo por una consulta.

## Orden de despliegue
Migración `0008` (la aplica el usuario en cada base), después la web y por último la API. Los campos nuevos son opcionales, pero una web vieja rechaza los eventos nuevos porque valida con `strictObject`.

## Fases
1. **Contrato (hecha).** `packages/shared`: `history`, `clarificationAnswer` y `refine` en el pedido; evento `clarification`; `remainingToday` en `reply` y `abstention`. La web trata `clarification` como respuesta inválida hasta la fase 4.
2. **Base y cuota.** Migración `0008_assistant_conversation` (`kind`, `prompt_tokens`, `completion_tokens` e índice por fecha), reglas y servicio de la cuota, `ASSISTANT_DAILY_TOKEN_LIMIT`.
3. **Bucle y presentación.** Servicio de contexto (RN-30: se vuelven a validar los ids), plan con `clarification`, parches (`applyPlanPatch`), prompts, presentación, servicio y controlador.
4. **Web.** Historial en el pedido, turno de repregunta con chips, chips "Más barato" y "Abierto ahora", contador "Te quedan N".
5. **Cierre.** Casos de dos vueltas en el golden set, docs (RN-31, `sad.md`, `data_model.md`, `screens.md`), CHANGELOG, `/evaluate`, commit y PR.
