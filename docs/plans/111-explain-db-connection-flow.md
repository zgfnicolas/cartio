# Plan: explicar en el código el flujo de la conexión a la base

Fecha: 2026-12-01 · Issue: #111 · Rama: `docs/111-flujo-de-la-conexion-a-la-base` · Estado: En revisión

## Contexto
El #109 (PR #110) agregó `DB_PORT` y `resolveDatabaseUrl`. Con solo leer el código no queda claro cómo se elige la base en desarrollo, prueba y producción, ni en qué orden se cargan los archivos de entorno. Este ticket agrega comentarios y no cambia el comportamiento.

## Pasos
- [x] `apps/api/src/db/database-url.ts`:
  - encabezado con las partes de una `DATABASE_URL`, una tabla de entornos y el papel de `DB_PORT`;
  - JSDoc con `@param`, `@returns`, `@throws` y `@example` en `resolveDatabaseUrl`, `describeDatabaseTarget` y `parseDbPort`.
- [x] `apps/api/drizzle.config.ts`:
  - encabezado con los flujos de migración, local y a Supabase (Git Bash y PowerShell);
  - pasos numerados: carga de los `.env` y su prioridad, resolución de la base y la línea que muestra el destino.

## Verificación
- `npm test`: 19 tests en verde. `npm run typecheck` en verde. `npm run db:check` sin diferencias.
