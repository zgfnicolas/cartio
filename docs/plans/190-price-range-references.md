# Plan — #190 · Referencias del rango de precio

Ticket: #190 (sub-issue de la spec #22). Rama: `feat/190-referencias-de-precio` desde `develop`.
PR hacia `develop` con `Closes #190`.

## Objetivo y alcance

Quien filtra o mira una tarjeta sabe cuánto significa cada `$`. Las referencias ya están
decididas en `docs/data_model.md` › Rango de precio, como gasto por persona: `$` hasta
$8.000, `$$` hasta $15.000, `$$$` hasta $25.000 y `$$$$` más de $25.000. Hoy la web no las
muestra en ningún lado y el texto para lectores de pantalla dice "Rango de precio: 2 de 4",
que no informa nada.

**Dentro:** el mapa `PRICE_RANGE_REFERENCES`, los chips de la hoja de filtros con símbolo y
referencia, la leyenda "por persona", el `aria-label` significativo en tarjeta y ficha, tests
y documentación (`CHANGELOG.md`; `data_model.md` no cambia porque sigue siendo la fuente y ya
tiene los valores).

**Fuera:** cambiar los valores de las referencias (son del modelo de datos), mostrarlas en la
tarjeta o la ficha de forma visible (el ticket solo pide el `aria-label` ahí), cualquier cambio
de API o de base.

## Base existente

- `apps/web/src/lib/merchant-labels.ts` ya tiene `formatPriceRange` (`'$'.repeat`) y
  `formatPriceRangeLabel` (`Rango de precio: N de 4`), usados en tres puntos:
  - **tarjeta** (`merchant-card.tsx`) y **ficha** (`merchant-profile-screen.tsx`): símbolo
    visible `aria-hidden` + `sr-only` con el label — el cambio de `formatPriceRangeLabel`
    alcanza para cumplir el criterio del lector de pantalla en ambos;
  - **barra de filtros** (`merchant-filters-bar.tsx`): el chip removible del filtro aplicado
    se lee "Quitar filtro: Rango de precio: N de 4" — también mejora solo.
- La hoja (`merchant-filters-sheet.tsx`) muestra los chips de precio como solo el símbolo en
  `font-mono`, con `aria-label={formatPriceRangeLabel(price)}` sobre texto visible `$$` —
  hoy viola el espíritu de "Label in Name" (WCAG 2.5.3) porque el nombre no empieza con lo
  visible.
- `Section` de la hoja ya admite `hint` (lo usa "Puntuación mínima").

## Decisiones para revisar

1. **El mapa guarda el texto en minúscula** (`'hasta $8.000'`, `'más de $25.000'`), porque los
   dos usos son en medio de una oración: "`$$` · hasta $15.000" y "Rango de precio: hasta
   $15.000 por persona". `data_model.md` lo escribe con mayúscula porque encabeza la tabla;
   los valores son los mismos.
2. **`formatPriceRangeLabel` cambia a `Rango de precio: <referencia> por persona`** y se usa
   igual en tarjeta, ficha y chips removibles de la barra. Ejemplos: "Rango de precio: hasta
   $15.000 por persona", "Rango de precio: más de $25.000 por persona". El formato viejo
   ("N de 4") desaparece: no le decía nada a nadie.
3. **En la hoja, el `aria-label` del chip se elimina** y el nombre accesible pasa a ser el
   texto visible "`$$` · hasta $15.000" (Label in Name). La leyenda "por persona" va en el
   `hint` de la `Section` ("Gasto por persona."), como ya hace "Puntuación mínima" con su
   aclaración — así no se repite en los cuatro chips.
4. **El chip deja `min-w-12 justify-center`**: con la referencia el contenido manda y el ancho
   mínimo ya no aplica; conserva `font-mono` solo en el símbolo para que los `$` se alineen.
5. **Los tests nuevos del formateo van en `merchant-labels.test.ts`** (archivo nuevo: hoy no
   existe), con los cuatro valores; el diálogo se cubre en `merchant-filters.test.tsx`.

## Implementación propuesta

1. `merchant-labels.ts`: agregar `PRICE_RANGE_REFERENCES` con
   `satisfies Record<MerchantPriceRange, string>` (un rango nuevo sin referencia no compila)
   y reescribir `formatPriceRangeLabel` sobre el mapa.
2. `merchant-filters-sheet.tsx`: chips con `<span className="font-mono">{símbolo}</span> ·
   {referencia}`, sin `aria-label`, sin `min-w-12 justify-center`, y `hint` "Gasto por
   persona." en la `Section`.
3. Tests: `merchant-labels.test.ts` nuevo con los cuatro valores de referencia y label;
   actualizar `merchant-filters.test.tsx` (texto de los chips y nombres de los removibles),
   `merchant-card.test.tsx` y `merchant-profile-screen.test.tsx` donde afirmen el label viejo.
4. `CHANGELOG.md` y este plan.

## Fases y pruebas

### Fase 1 — Mapa, formato y hoja

- Implementar 1 y 2.
- Tests del formateo con los cuatro valores y del diálogo; actualizar los tests que citen
  "N de 4". axe del diálogo sigue en verde.
- Verificar tests afectados, lint y typecheck.

### Fase 2 — Documentación y cierre

- Entrada en `CHANGELOG.md`, cierre de este plan.
- Verificación completa: `npm test`, `npm run lint`, `npm run typecheck` y formato.
  Detenerse antes del commit.

## Verificación previa

- Sin revisión visual en navegador real salvo corrida local con permiso; la cobertura queda
  en jsdom + axe, como en tickets anteriores de la web.
- `/evaluate` se intenta antes del PR; si no hay cuota, se revisa a mano y se aclara en la
  descripción.

## Estado final

- Fase 1 completa: `PRICE_RANGE_REFERENCES` con los cuatro valores, `formatPriceRangeLabel` reescrito, chips de la hoja con símbolo y referencia, hint "Gasto por persona." y sin `aria-label` (Label in Name). 12 tests nuevos/actualizados en verde, incluidos los del diálogo.
- **Desviación de la decisión 1/5 del plan:** `MerchantPriceRange` es `number` (`z.int().min(1).max(4)` en shared), no una unión de literales, así que `satisfies Record<MerchantPriceRange, string>` no da exhaustividad real y la indexación no compila. El mapa quedó anotado como `Record<MerchantPriceRange, string>` y la cobertura de los cuatro valores la garantiza `merchant-labels.test.ts` contra `MERCHANT_PRICE_RANGES`.
- Fase 2 completa: entrada en `CHANGELOG.md`. `docs/design.md` no cambia: el ticket no lo pide y la referencia es contenido, no diseño.
- Pendiente: commit, a la espera de revisión del usuario.
