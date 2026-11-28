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
