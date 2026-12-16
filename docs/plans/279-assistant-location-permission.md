# Plan #279: ubicación con permiso en el asistente

Spec 17 (#274), ticket 17.6. Rama `feat/279-ubicacion-en-el-asistente`. PR hacia `develop` con `Closes #279` y `Refs: HU-11, RN-30, RN-31, RNF-09`.

## Decisiones

- **Evento `abstention` con motivo opcional:** en `packages/shared/src/assistant.ts`, ampliar `abstention.data` con `reason: z.literal('location_required').optional()` y `message: z.enum(['No encontré eso en Cartio', 'Necesito tu ubicación para buscar cerca tuyo'])`. Mantiene compatibilidad hacia atrás y permite que la web ofrezca activar la ubicación cuando falta.
- **Corte temprano en el bucle (`assistant-loop.service.ts`):** si el plan pide `near: true` o `sort === 'distance'` y falta `input.location`, el servidor corta antes de llamar herramientas o gastar más rondas en Groq, abre el stream con `searching` y devuelve `location_unavailable`. Si el modelo pide `near: true` sin plan previo, `buildAssistantPresentation` también detecta `location_unavailable` y responde con `reason: 'location_required'`.
- **Distancia siempre que haya ubicación, radio solo con `near: true`:** los repositorios del asistente (`merchants-assistant.repository.ts` y `menu-assistant.repository.ts`) separan `location` (calcula `distanceMeters` con PostGIS) de `near: boolean` (aplica `ST_DWithin` y orden KNN). `findEligibleIds` solo filtra por radio cuando `near === true`.
- **Privacidad (RNF-09):** `useUserLocation` vive en `AssistantProvider` (solo memoria de la pestaña; se limpia al cambiar de cuenta o cerrar sesión). Se redondea a 100 m en web y de nuevo en la API. Nunca se persiste en DB, URL ni storage, ni entra en logs ni en el prompt de Groq.
- **Reutilizar `LocationPermissionDialog`:** agregar `description?: string` opcional en `location-permission-dialog.tsx` para adaptar el texto al asistente sin duplicar el diálogo.
- **Chip `"Cerca mío"`:** `availableRefinements(turn, hasLocation)` lo suma debajo de la última respuesta solo cuando la ubicación está lista (`status === 'ready'`) y la búsqueda no fue ya `near: true`.

## Fases

1. **Contrato compartido (`packages/shared`) (hecha).** `assistantStreamEventSchema` (`abstention` con `reason?: 'location_required'` y mensaje fijo cerrado) y tests en `packages/shared/src/assistant.test.ts`.
2. **API (`apps/api`) (hecha).** Pasar `location` siempre que exista, calcular `distanceMeters` sin filtrar por radio cuando `near` es `false`, corte temprano en el bucle y presentación con `reason: 'location_required'`, y tests unitarios.
3. **Web (`apps/web`) (hecha).** `LocationPermissionDialog` reutilizable, `useUserLocation` en `AssistantProvider`, botón `"Usar mi ubicación"`, manejo de permiso concedido/negado/error, chip `"Cerca mío"`, abstención por falta de ubicación y tests de comportamiento + `axe-core`.
4. **Cierre (hecha).** Actualizar `docs/screens.md` (HU-11) y `CHANGELOG.md`, correr verificación completa de workspaces y `/evaluate` antes de commit, push y PR.

## Fuera de alcance

- Guardar la ubicación del usuario en base de datos, perfil, URL o `localStorage` (RNF-09).
- Cambiar `NEARBY_DEFAULT_RADIUS_METERS` o los umbrales de búsqueda híbrida.
- Correr el golden set contra Groq en vivo (queda a cargo del usuario por cuota diaria).
