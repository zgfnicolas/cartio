# Plan: ignorar TypeScript 7 en Dependabot

Fecha: 2026-12-01 · Issue: #117 · Rama: `chore/117-ignora-typescript-7-en-dependabot` · Estado: En revisión (PR abierto)

## Contexto
Apenas se mergeó #114, Dependabot propuso subir `typescript` de la 6.0.3 a la 7.0.2: primero en #115 y, cuando ese se cerró solo, en #116. Los dos se cerraron sin mergear.

El proyecto descarta TypeScript 7 por ahora: typescript-eslint, hasta su última versión (8.74.0), exige `typescript <6.1.0`. La Fase 1 del plan base no podría instalarlo.

Hay dos motivos por los que va a volver a aparecer cada semana:
- **El cooldown no lo frena:** la 7.0.2 tiene 146 días, más que los 90 que #114 pide para una mayor.
- **Cerrar el PR de un grupo no lo silencia:** Dependabot lo vuelve a abrir.

## Decisión
Una regla `ignore` en el bloque npm de `.github/dependabot.yml`, solo para las mayores de `typescript`:

```yaml
    ignore:
      # TypeScript 7: typescript-eslint exige typescript <6.1.0 (docs/stack.md, #117).
      # Sacar esta regla cuando typescript-eslint soporte TypeScript 7.
      - dependency-name: typescript
        update-types: ["version-update:semver-major"]
```

- Los parches y las menores de la 6.x se siguen proponiendo.
- **Descartado:** el comando `@dependabot ignore typescript major version` en el PR. Hace lo mismo, pero guarda la regla en GitHub y no en el repo, y nadie ve el motivo.
- **Aviso de seguridad:** la regla no frena los parches ni las menores de la 6.x, que traen casi todas las correcciones. Si aparece un aviso de `typescript` que solo se corrige en la 7, Dependabot podría no proponerlo: se revisa a mano y, si hace falta, se saca la regla.
- **Condición de salida:** typescript-eslint con soporte para TypeScript 7. Ese día se saca la regla y se actualiza la fila de `typescript` en `docs/stack.md`.

## Pasos
- [x] Con permiso: issue #117 y rama desde `develop` actualizado (`247c9b9`, el merge de #114).
- [x] `.github/dependabot.yml`: la regla `ignore` con su comentario.
- [x] `docs/stack.md`, fila de `typescript`: la regla y la condición de salida.
- [x] `CHANGELOG.md` › `[Sin publicar]`: una entrada.
- [x] Con permiso: commit, push y PR hacia `develop` con `Closes #117`, mergeado con squash.
- [x] Evaluación (seis agentes, a mano): sin hallazgos altos ni medios. Bajos resueltos: referencias a la excepción en CONTRIBUTING y en el cooldown de `docs/stack.md`, nota del aviso de seguridad y versiones de typescript-eslint. Queda para después: mencionar `ignore` en la skill `js-project-configuration`.

## Verificación
- `npm test`, `npm run lint` y `npm run typecheck` en verde.
- Después del merge, *Insights › Dependency graph › Dependabot* no muestra errores de configuración, y el lunes siguiente Dependabot no propone `typescript` 7.
