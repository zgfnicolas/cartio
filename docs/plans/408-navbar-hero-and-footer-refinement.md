# Plan #408 — Simplificación del navbar visitante, CTAs del hero y reestructuración del footer

## Objetivo
Refinar la portada pública y el marco común en `apps/web` sin tocar la API ni la base de datos:
1. En `TopNav`, dejar únicamente el botón `"Ingresar"` para visitantes (quitando `"Probar demo"` y `"Crear cuenta"`).
2. En `HomeHeroStage`, quitar `"Cómo funciona"`, cambiar `"Explorar ahora"` a `"Explorar platos"` (`/?mode=platos#explorar`) con flecha hacia abajo (`ArrowDown`) a la derecha, acortar `"Probar demo en un clic"` a `"Probar demo"` con ícono `Play` (y sumar `Map` en `"Ver mapa"` cuando el modo demo está desactivado), y agregar `"Preguntar a la IA"` con ícono `Sparkles` abriendo el panel flotante (con fallback a `/asistente`), todos con foco visible `outline-ink` sobre `bg-orange`.
3. En `AppFooter` y `footer-links.ts`, quitar la franja superior `"¿Ya sabés qué comer hoy?"` y reestructurar el pie sobre `bg-ink`: ícono naranja solo a la izquierda (sin texto `"cartio"`), 3 columnas sin numeración (`Sobre nosotros`, `Descubrí`, `Contacto` con bloque informativo de PWA instalable), línea divisoria horizontal y barra inferior con copyright a la izquierda y enlaces legales horizontales a la derecha (`footerLegalLinksFor`).

## Reglas e historias involucradas
- `HU-11` (acceso al asistente desde el hero)
- `RN-27` (filtrado de enlaces del pie por audiencia)
- `RN-30` (el asistente que abre el botón solo responde con datos del sistema)
- `RNF-05` (contraste WCAG 2.2 AA en `bg-ink` y foco `outline-ink` en `bg-orange`, áreas táctiles `min-h-11`)
- `RNF-09` y Ley 25.326 (contacto y enlaces legales accesibles en el pie)

## Criterios de aceptación
- Dado un visitante en `/`, cuando mira `TopNav`, entonces solo ve `"Ingresar"` en la zona de cuenta (ni `"Probar demo"` ni `"Crear cuenta"` ni con `NEXT_PUBLIC_DEMO_MODE=true`).
- Dado un visitante en `/`, cuando mira `HomeHeroStage`, entonces no ve `"Cómo funciona"` y ve `"Explorar platos"` (`/?mode=platos#explorar` con `ArrowDown`), `"Probar demo"` (`Play`, o `"Ver mapa"` con `Map`) y `"Preguntar a la IA"` (`Sparkles`), que abre el panel flotante dentro de `AssistantProvider` (mostrando `VisitorInvite` sin consultar la IA) o navega a `/asistente` fuera del provider.
- Dado cualquier usuario en una vista con pie, cuando mira `AppFooter`, entonces no ve `"¿Ya sabés qué comer hoy?"` ni índices `01..04`; ve el ícono naranja solo a la izquierda, las 3 columnas filtradas por rol (`RN-27`) con el bloque informativo de PWA en `Contacto`, y la barra inferior con copyright y los 3 enlaces legales.

## Fases
1. **Fase 1:** `TopNav` (`top-nav.tsx`).
2. **Fase 2:** `useOptionalAssistant` en `assistant-provider.tsx` y CTAs de `HomeHeroStage` (`home-hero-stage.tsx`).
3. **Fase 3:** `footer-links.ts` (`FooterSectionId`, `footerLegalLinksFor`) y `AppFooter` (`app-footer.tsx`).
4. **Fase 4:** Actualización de tests (`top-nav.test.tsx`, `navigation-bars.test.tsx`, `home-landing.test.tsx`, `footer-links.test.ts`, `app-footer.test.tsx`), `docs/screens.md`, `docs/design.md` y `CHANGELOG.md`, más verificación acotada (`typecheck -w apps/web`, tests afectados, Prettier y ESLint).
