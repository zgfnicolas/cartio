# apps/api

API REST de Cartio: Express 5, Drizzle ORM, Zod. Arquitectura en capas por módulo (ver AGENTS.md y docs/sad.md).

Se arma en las fases 1 a 4 de docs/plans/2026-11-30_project-foundation.md.

```
src/
├── config/          # variables de entorno validadas con Zod, logger
├── db/              # esquema Drizzle (schema/), seed (seed/)
├── middlewares/     # auth, permisos, errores, límites de uso, request id
├── lib/             # JWT, hashing, correo, embeddings, cliente del LLM
├── modules/         # auth, merchants, menu, stamps, redemptions, reviews, assistant, admin
├── app.ts           # arma Express sin escuchar (para los tests)
└── server.ts        # levanta el servidor
drizzle/             # migraciones generadas (no editar a mano)
```

## Base de datos

1. `docker compose up -d` levanta PostgreSQL 17 con PostGIS y pgvector, pgAdmin y Mailpit.
2. Copiá `.env.example` a `.env` en esta carpeta y completá `DEMO_SEED_PASSWORD` (mínimo 12 caracteres).
3. `npm run db:migrate` aplica `drizzle/`: primero las extensiones, después el esquema.
4. `npm run db:seed` vacía y recarga los datos de demo.

- **Esquema:** `src/db/schema/`, con un archivo por área. Después de cambiarlo, `npm run db:generate -- --name <qué-cambia>` genera la migración (con confirmación, ver `.agents/rules/migrations.md`) y `npm run db:check` verifica que el esquema y las migraciones coincidan. Nunca `drizzle-kit push`.
- **Cuentas de demo:** `admin@cartio.test`, `owner@cartio.test`, `staff@cartio.test` y `customer@cartio.test`, todas con la contraseña de `DEMO_SEED_PASSWORD`.
- **pgAdmin:** http://127.0.0.1:5050. El servidor "Cartio local" ya aparece registrado; la primera vez pide la contraseña de la base (`cartio`).
