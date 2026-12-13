# Plan: íconos de tipo de comercio, "Cerrado" y "Nuevo" (#189)

Fecha: 2026-12-12 · Spec 9 (#22) · Rama: `feat/189-iconos-de-comercio`
Estado: propuesto, pendiente de revisión.

## Objetivo y alcance

Los chips de tipo de la barra de filtros y los badges de la tarjeta y de la ficha llevan un ícono de lucide a la izquierda del texto, así se reconocen sin leer: tipo de comercio (`UtensilsCrossed`, `Coffee`, `IceCreamCone`, `Hamburger`, `Croissant`), "Cerrado" (`Lock`) y "Nuevo" (`BadgePlus`). "Abierto ahora" sigue con el punto `success`. Todo es decorativo (`aria-hidden`): el nombre accesible sigue siendo el texto. RN-14 ("Nuevo" hasta 3 reseñas) y RN-41 ("Abierto ahora" / "Cerrado") no cambian: es un trabajo puramente visual.

Fuera de alcance: cambiar la lógica de `isNew` u `openNow`, tocar la API o `packages/shared`, agregar dependencias (`lucide-react` 1.70 ya trae los 8 íconos, verificado en `node_modules`), rediseñar la tarjeta o la ficha, e íconos para las etiquetas de producto ("Sin TACC", "Vegano"), que el ticket no menciona. No hay migraciones ni dependencias nuevas.

## Base existente

- `apps/web/src/lib/merchant-labels.ts` ya existe con `MERCHANT_TYPE_LABELS` (`satisfies Record<MerchantType, string>`), el tipo `MerchantType` derivado del esquema compartido y los labels de etiquetas: es el lugar natural del mapa de íconos que pide el ticket.
- `Badge` (`src/components/ui/badge.tsx`) ya rinde el punto `success` automáticamente en la variante `open`; las demás variantes muestran solo el texto. No tiene regla de tamaño para svg.
- `Chip` (`src/components/ui/chip.tsx`) ya impone `[&_svg]:size-4` (16 px) a cualquier ícono hijo, como hacen hoy `SlidersHorizontal`, `LocateFixed` y `Star`.
- Los puntos de uso:
  - `merchant-filters-bar.tsx`: chips rápidos de tipo (texto solo) y chip "Abierto ahora" con punto.
  - `merchant-filters-sheet.tsx`: chips de "Tipo" en la hoja de filtros (texto solo).
  - `merchant-card.tsx`: `<Badge variant="open|closed">` y `<Badge variant="tag">Nuevo</Badge>`; el tipo va como texto en la línea "Tipo · distancia · $$", **no** como badge.
  - `merchant-profile-screen.tsx`: `<Badge variant="default">` de tipo y `<Badge variant="tag">Nuevo</Badge>`; "Abierto"/"Cerrado" aparece como punto + texto en la línea de horarios (`InfoLine`), **no** como badge.
  - `merchant-menu-section.tsx`: los productos con menos de 3 reseñas también llevan `<Badge variant="tag">Nuevo</Badge>` (RN-14 a nivel producto).
- `docs/design.md` › Íconos (línea 105) pide 20 px en botones y 24 px en navegación, sin definir badges ni chips; › Badges y chips es la sección a documentar.

## Decisiones para revisar

1. **Tamaño escrito: 16 px en chips, 14 px en badges.** El chip ya impone `size-4` (16 px) y no se toca. Para el badge, que lleva texto `caption` de 12 px, 20 px sería desproporcionado: se adopta `size-3.5` (14 px), el mismo tamaño que ya usa el pin de la dirección en la tarjeta junto a texto de 12 px. Se implementa como regla `[&_svg]:size-3.5 [&_svg]:shrink-0` en `badgeVariants` y se documenta en `docs/design.md` › Badges y chips junto con el mapa de íconos, cumpliendo el criterio de "decidido y escrito".
2. **"Cerrado" en la ficha no es un badge.** Hoy la ficha muestra el estado como punto + texto en la línea de horarios (patrón del artefacto: punto `success` para abierto, punto `ink-muted` para cerrado). El criterio de aceptación habla de "el badge 'Cerrado'" en tarjeta y ficha, pero en la ficha no existe como badge. Propuesta: en la tarjeta, `Lock` en el badge (sin discusión); en la ficha, reemplazar el punto gris por el `Lock` en la línea de horarios —el punto gris no aporta información y el candado se reconoce sin leer—, conservando el punto `success` para "Abierto". La alternativa estricta es no tocar la ficha; si preferís eso, lo digo en el PR como desviación justificada del criterio.
3. **El "Nuevo" de los productos del menú lleva el mismo ícono.** El ticket describe el badge "Nuevo" del comercio (tarjeta y ficha), pero el mismo badge con el mismo significado (RN-14) aparece en los productos de la ficha. Un "Nuevo" con ícono en un lado y sin ícono en otro sería inconsistente, así que se incluye; el costo es una línea por uso. Si preferís el alcance estricto, se deja fuera.
4. **Los chips de tipo de la hoja de filtros también llevan ícono.** El criterio dice "la barra de filtros", pero la hoja muestra los mismos chips de tipo dentro de la misma UI de filtros; se incluyen por consistencia. El texto en línea "Tipo · distancia · $$" de la tarjeta **no** lleva ícono: no es un chip ni un badge, y agregarlo ahí sí sería salirse del ticket.
5. **Mecánica de implementación.** Un solo mapa `MERCHANT_TYPE_ICONS` en `src/lib/merchant-labels.ts` con `satisfies Record<MerchantType, LucideIcon>` (un tipo nuevo sin ícono no compila, como pide el criterio). Los íconos van como hijos `aria-hidden` en cada uso, salvo "Cerrado": la variante `closed` del `Badge` lo rinde automáticamente, en simetría con el punto `success` que ya rinde la variante `open` —así ningún uso futuro puede olvidarlo. "Nuevo" no puede automatizarse porque comparte la variante `tag` con las etiquetas de producto. Nada de íconos sin texto ni de color como único indicador: no cambia la accesibilidad actual, solo se agrega redundancia visual.

## Implementación propuesta

| Lugar | Cambio |
| --- | --- |
| `apps/web/src/lib/merchant-labels.ts` | `MERCHANT_TYPE_ICONS` con los 5 íconos de tipo. |
| `apps/web/src/components/ui/badge.tsx` | Regla de tamaño `[&_svg]:size-3.5` en `badgeVariants`; la variante `closed` rinde `Lock` con `aria-hidden`. |
| `apps/web/src/components/merchants/merchant-card.tsx` | `BadgePlus` en el badge "Nuevo" (el de "Cerrado" viene solo por la variante). |
| `apps/web/src/components/merchant-profile/merchant-profile-screen.tsx` | Ícono de tipo en el badge de tipo, `BadgePlus` en "Nuevo" y `Lock` en la línea de horarios cuando está cerrado (decisión 2). |
| `apps/web/src/components/merchant-profile/merchant-menu-section.tsx` | `BadgePlus` en el "Nuevo" de productos (decisión 3). |
| `apps/web/src/components/merchants/merchant-filters-bar.tsx` y `merchant-filters-sheet.tsx` | Ícono de tipo en los chips de tipo de la barra y de la hoja (decisión 4). |
| `docs/design.md` | › Badges y chips documenta el mapa de íconos y el tamaño decidido. |
| `CHANGELOG.md` | Entrada en `[Sin publicar]`. |

El detalle de archivos puede ajustarse sin cambiar el alcance; no tocar `packages/shared` ni `apps/api`.

## Fases y pruebas

### Fase 1 — Mapa, badges y chips

- Implementar el mapa, la regla de tamaño en `Badge`, el `Lock` automático de la variante `closed` y los íconos en todos los puntos de uso.
- Tests de la tarjeta, de la ficha, del menú y de los filtros (Vitest + Testing Library): el badge/chip correcto contiene un svg `aria-hidden` (consulta por el texto del badge y el svg dentro), "Abierto ahora" conserva su punto y no gana ícono nuevo, el nombre accesible sigue siendo el texto (los tests existentes de `getByRole`/`getByText` no se rompen), y axe sin violaciones en tarjeta, ficha y filtros. Test de tipo: `MERCHANT_TYPE_ICONS` cubre las cinco claves (satisface el `satisfies` en tiempo de compilación).
- Verificar tests afectados, lint y typecheck. Detenerse al terminar la fase si el flujo lo exige.

### Fase 2 — Documentación y cierre

- Documentar el mapa y el tamaño en `docs/design.md` › Badges y chips, entrada en `CHANGELOG.md` y actualización de este plan.
- Verificación completa: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build` y formato. Detenerse antes del commit.

## Verificación previa

- Sin revisión visual en navegador real salvo corrida local con permiso; la cobertura queda en jsdom + axe, como en tickets anteriores de la web.
- `/evaluate` se intenta antes del PR; si no hay cuota, se revisa a mano y se aclara en la descripción.

## Estado final

- Fase 1 completa: mapa `MERCHANT_TYPE_ICONS`, `Badge` con regla de tamaño (`[&_svg]:size-3.5`) y `Lock` automático en la variante `closed`; íconos en tarjeta, ficha, menú, barra y hoja de filtros. 42 tests en verde en los cinco archivos afectados, axe incluido.
- Fase 2 completa: `docs/design.md` › Badges y chips documenta el mapa y los tamaños (16 px chips, 14 px badges); entrada en `CHANGELOG.md`.
- Sin desviaciones del plan aprobado: las cinco decisiones se implementaron como se acordó.
- Pendiente: commit, a la espera de revisión del usuario.
