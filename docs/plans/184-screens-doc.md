# Plan: documento de pantallas y flujos (#184)

Fecha: 2026-12-10 · Spec 8 (#21) · Rama: `docs/184-pantallas-y-flujos`
Estado: completo y pendiente de revisión antes del commit.

## Objetivo y alcance

Documentar en el repo el diseño del MVP tomando como fuente el artefacto [Cartio — diseño del MVP](https://claude.ai/artifact/PzySaKuh9pctYKXTCSEFTz), para que cada ticket de la web cite el tablero que implementa sin abrir el lienzo.

Fuera de alcance: cambiar código de la web, editar el artefacto y abrir los issues de las diferencias que todavía no tienen uno.

Es un cambio solo de documentación, de una fase.

## Cómo se hizo

1. Se leyeron los 80 tableros del artefacto (versión `1796787879-d0b8`): su texto y una captura de cada uno.
2. Se cruzó cada tablero con `docs/prd.md` (HU), `docs/business_rules.md` (RN) y los issues de las specs 8 a 13.
3. Se comparó con la web de `develop` (hasta #74, #77 y #78) para la sección de diferencias.

## Entregables

| Archivo | Cambio |
| --- | --- |
| `docs/screens.md` | Nuevo: esqueletos y patrones comunes, navegación por rol y tamaño (la de #186), decisiones, pantallas por historia (HU-01 a HU-27) con tableros, contenido, acciones, estados, RN y ticket, inconsistencias del artefacto, diferencias con lo implementado y tabla de tableros por historia |
| `docs/design.md` | Precedencia: el artefacto manda en pantallas y flujos y `design.md` en tokens y componentes; reemplaza el enlace al artefacto viejo |
| `AGENTS.md` | Línea de `docs/screens.md` en "Dónde está cada cosa" |
| `CHANGELOG.md` | Entrada en `[Sin publicar]` |

## Decisiones para revisar

1. **Lo que el artefacto no dibuja queda "sin diseño".** Eso incluye todos los estados de carga: se remiten a `design.md` › Esqueleto de carga.
2. **Inconsistencias del artefacto.** Se listan con lo que vale mientras tanto: el logo "Zarpo" es un resto de otra marca y manda `design.md`; `05e-resena-mobile` no se implementa; el panel lateral usa `orange-soft`, como dice #186.
3. **Diferencias sin issue.** El color `cream`, el ingreso con pestañas, la hoja de filtros y las pestañas de la ficha no tienen issue. Quedan señaladas en `screens.md` para abrirlas aparte, como sub-issues de #21 y #22.

## Verificación

- `npm run format:check`, `npm run lint`, `npm run typecheck` y `npm test`.
- Enlaces relativos de `screens.md` y `design.md` revisados a mano.
