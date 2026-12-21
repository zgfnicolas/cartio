# 345 — Política de privacidad al día con la anonimización

Issue: #345 · Reglas: RN-42, RN-16, RN-23 · Rama: `fix/345-privacidad-anonimizacion`

## Problema
`/terminos-y-privacidad` decía «No detectamos automáticamente los datos personales que escribas». Desde #322 (RN-42) eso es falso.

## Alcance
- Solo texto de `apps/web/app/terminos-y-privacidad/page.tsx`, su test y el CHANGELOG. Sin cambios de API ni de terceros (hoy solo Groq procesa la pregunta; OpenRouter entra con #324, que actualiza la política).

## Qué dice ahora (verificado contra el código)
- La pregunta al asistente se anonimiza antes de enviarse y de guardarse; el original no se guarda (`assistant.service.ts`).
- Reseñas, comentarios de plato y respuestas del dueño se guardan en original y anonimizado.
- El autor de la reseña ve su original; el admin ve el original de una reseña denunciada al moderar (RN-16). Público, Comercios (también al escribir sus respuestas), asistente y proveedores de IA ven solo lo anonimizado; los logs no guardan el texto libre.
- Alcance honesto: esfuerzo razonable, no una garantía.

## Hecho
- [x] Texto de la página, fecha de actualización y baja (RN-23).
- [x] Tests: `rn42 explica qué se tacha, quién ve cada versión y que no es una garantía` y ajustes de baja y fecha.
- [x] `/evaluate`: seis agentes; correcciones aplicadas (respuestas del dueño, moderación, pregunta sin original, logs).

## Verificación
`npx vitest run --root apps/web app/terminos-y-privacidad`, `npm run typecheck -w apps/web`, `npm run lint:changed`.
