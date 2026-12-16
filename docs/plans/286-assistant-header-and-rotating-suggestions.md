# Plan #286: encabezado "Asistente de IA" y preguntas de ejemplo rotativas

Ticket #286. Rama `feat/286-encabezado-y-sugerencias-asistente` desde `develop`. PR hacia `develop` con `Closes #286` y `Refs: HU-11`.

## Decisiones

- **Título `"Asistente de IA"`:** mantiene coherencia con ADR 0009 (español rioplatense) y con los textos del panel (`"proveedor externo de IA"`, `"Responde solo con comercios, platos y reseñas de Cartio."`).
- **Intervalo y control manual:** rotación cada **8 segundos** en el estado vacío, pausando en hover/foco y respetando `prefers-reduced-motion: reduce`, más el botón `"Otras ideas"` para cambiar a mano.
- **Sugerencias en abstención:** en una abstención se dejan **3 sugerencias fijas** (sin rotación ni `"Otras ideas"`) para no distraer mientras el usuario lee.
- **Gitflow:** issue y rama nueva desde `develop` para mantener el PR `#285` enfocado en `#279`.

## Fases

1. **Encabezado y catálogo (`assistant-panel.tsx`, `assistant-turns.ts`).** Mover `Sparkles` al lado de `"Asistente de IA"` en el header y ampliar `starterQuestions` a 12 preguntas (4 grupos de 3) con `starterQuestionBatch`.
2. **Rotación accesible (`assistant-conversation.tsx`).** Quitar `Sparkles` del estado vacío y agregar rotación cada 8 s en `StarterQuestions` (solo en el estado vacío), pausa en hover/foco, respeto a `prefers-reduced-motion` y botón `"Otras ideas"`.
3. **Tests y documentación.** Actualizar tests en `assistant-turns.test.ts` y `assistant-panel.test.tsx`, `docs/screens.md` (HU-11) y `CHANGELOG.md`, verificar workspaces y correr `/evaluate`.
