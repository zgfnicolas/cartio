# Plan #98 — Selector de ubicación en el mapa (12.5)

- **Issue:** [#98](https://github.com/zgfnicolas/cartio/issues/98) (Spec [#25](https://github.com/zgfnicolas/cartio/issues/25), bloqueado por [#97](https://github.com/zgfnicolas/cartio/issues/97) ya mergeado)
- **Rama prevista:** `feat/98-selector-ubicacion-mapa` desde `develop`

## Contexto y alcance

- El ticket [#97](https://github.com/zgfnicolas/cartio/issues/97) ya dejó instaladas las dependencias de Leaflet (`leaflet`, `react-leaflet`, `@types/leaflet`), la CSP para teselas de OpenStreetMap (`apps/web/src/lib/security-headers.ts` y `apps/web/proxy.ts`), los estilos en `@layer vendor` (`apps/web/src/styles/globals.css`) y las utilidades de ejes, centro por defecto y URL de teselas (`apps/web/src/lib/merchants/map.ts`).
- Las pantallas de destino —perfil del comercio del dueño ([#88](https://github.com/zgfnicolas/cartio/issues/88), `14a-panel-perfil-desktop`) y alta del administrador ([#92](https://github.com/zgfnicolas/cartio/issues/92), `15b-admin-alta-desktop`)— todavía están abiertas y no existen en `apps/web/app/`.
- Para no invadir el alcance de `#88` ni `#92`, este ticket implementa el componente reutilizable `LocationPicker`, con validación Zod compartida (`merchantLocationSchema` de `@cartio/shared`), accesibilidad completa por teclado y contrato listo para conectar directo con `Controller` de React Hook Form en ambas pantallas.

## Decisiones aplicadas

1. **Sin dependencias nuevas:** reutiliza `leaflet`, `react-leaflet` y `apps/web/src/lib/merchants/map.ts` de `#97`.
2. **Carga diferida sin SSR:** `LocationPicker` monta `LocationPickerCanvas` con `next/dynamic(..., { ssr: false })` y un esqueleto opaco (`bg-paper` sobre `bg-sunken`) para evitar CLS y no cargar Leaflet en el servidor.
3. **Interacción dual accesible (mapa + teclado, RNF-05):**
   - **Mapa interactivo:** tocar cualquier punto coloca o mueve el marcador `orange` (`L.divIcon` sin `style` inline y con texto `sr-only`, `draggable` con `dragend`, normalizando longitudes envueltas), con `isolation: isolate`.
   - **Entradas numéricas sincronizadas:** campos **Latitud** y **Longitud** (`Field` / `Input` de `ui/`, `inputMode="decimal"`, en grilla `@container` `@sm:grid-cols-2`) sincronizados bidireccionalmente con el marcador, permitiendo ajuste fino y operación completa por teclado o lector de pantalla.
4. **Validación y precisión (`merchantLocationSchema`, RN-04, RN-20):**
   - Helper puro `apps/web/src/lib/merchants/location-picker.ts`: redondea coordenadas a 6 decimales (`~11 cm`, precisión adecuada para la geocerca de 150 m de RN-04), valida `latitude` en `[-90, 90]` y `longitude` en `[-180, 180]` contra `merchantLocationSchema` y devuelve mensajes claros en español rioplatense.
   - Si las coordenadas ingresadas manualmente son inválidas o incompletas, muestra el error en el campo y emite `onChange(null)` al formulario padre para evitar que se guarden coordenadas viejas.
5. **Contrato del componente (listo para `#88` y `#92`):**
   - `LocationPicker` acepta `value: MerchantLocation | null`, `onChange: (location: MerchantLocation | null) => void`, `label?: string`, `description?: string`, `required?: boolean`, `error?: string` y `disabled?: boolean`.

## Archivos a crear o modificar

### Fase 1 — Utilidades de validación y componente `LocationPicker`

- `apps/web/src/lib/merchants/location-picker.ts` (parseo, redondeo a 6 decimales, formato y validación con `merchantLocationSchema`)
- `apps/web/src/lib/merchants/location-picker.test.ts` (tests unitarios en `node`)
- `apps/web/src/components/merchants/location-picker-canvas.tsx` (lienzo Leaflet con click en el mapa, marcador `orange` arrastrable y centrado al cambiar `value` o usar ubicación)
- `apps/web/src/components/merchants/location-picker.tsx` (componente con carga dinámica `ssr: false` y campos Latitud/Longitud sincronizados)

### Fase 2 — Tests de componente, documentación y cierre

- `apps/web/src/components/merchants/location-picker.test.tsx` (tests con Vitest + Testing Library + `axe-core`)
- `CHANGELOG.md`
- `apps/web/README.md`
- `docs/screens.md` (aclaración de que el selector reutilizable quedó listo en `#98` para integrarlo en `#88` y `#92`)

## Fases de ejecución

1. **Fase 1 — Utilidades de validación y componente `LocationPicker`**
   - Crear `location-picker.ts`, `location-picker.test.ts`, `location-picker-canvas.tsx` y `location-picker.tsx`.
   - **Verificación:** `npm run format:changed`, `npm run lint:changed`, `npm run typecheck -w apps/web`, `npm test -w apps/web -- src/lib/merchants/location-picker.test.ts`.
2. **Fase 2 — Tests de componente, documentación, build y `/evaluate`**
   - Crear `location-picker.test.tsx`, actualizar `CHANGELOG.md`, `apps/web/README.md` y `docs/screens.md`.
   - **Verificación de cierre:** `npm run format:changed`, `npm run lint:changed`, `npm run typecheck`, `npm run build -w apps/web`, `npm test -w apps/web -- src/components/merchants/location-picker.test.tsx src/lib/merchants/location-picker.test.ts` y `/evaluate` (6 agentes).

## Fuera de alcance

- Construir las pantallas completas de perfil del dueño ([#88](https://github.com/zgfnicolas/cartio/issues/88)) y alta del administrador ([#92](https://github.com/zgfnicolas/cartio/issues/92)), que integrarán `<LocationPicker />` en sus respectivos tickets.
