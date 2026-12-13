# apps/api

API REST de Cartio: Express 5, Drizzle ORM, Zod. Arquitectura en capas por módulo (ver AGENTS.md y docs/sad.md).

Se arma en las fases 1 a 4 de docs/plans/2026-11-30_project-foundation.md.

```
src/
├── config/          # variables de entorno validadas con Zod, logger
├── db/              # esquema Drizzle (schema/), seed (seed/)
├── middlewares/     # auth, permisos, errores, límites de uso, request id
├── lib/             # JWT, hashing, correo (mail/), imágenes (storage/), embeddings, cliente del LLM
├── modules/         # auth, merchants, menu, stamps, redemptions, reviews, assistant, admin
├── app.ts           # arma Express sin escuchar (para los tests)
└── server.ts        # levanta el servidor
drizzle/             # migraciones generadas (no editar a mano)
```

## Arrancar la API

- **Desarrollo:** `npm run dev -w apps/api` corre `src/server.ts` con `--watch` y carga el `.env` de la raíz y el de esta carpeta. `npm run dev` de la raíz también levanta la web, que llega en #69.
- **Producción:** `npm run build -w apps/api` y `node apps/api/dist/server.js` desde la raíz (ADR 0012).
- **Salud:** `GET /api/health` (el proceso responde) y `GET /api/health/ready` (además consulta la base). Con `PROXY_SECRET` definido, todo menos `/api/health` exige el header `X-Proxy-Secret` (docs/sad.md).

Para usar autenticación local, definí `JWT_SECRET` en `apps/api/.env` con al menos 32 bytes aleatorios. Podés generarlo con `openssl rand -base64 48`; no reutilices secretos entre entornos. En producción es obligatorio.

## Base de datos

1. `docker compose up -d` levanta PostgreSQL 17 con PostGIS y pgvector, pgAdmin y Mailpit.
2. Copiá `.env.example` a `.env` en esta carpeta y completá `DEMO_SEED_PASSWORD` (mínimo 12 caracteres).
3. `npm run db:migrate` aplica `drizzle/`: primero las extensiones, después el esquema.
4. `npm run db:seed` vacía y recarga los datos de demo. Solo corre contra una base local (`localhost`, `127.0.0.1` o `db`); para recargar la base de la demo en Supabase hacen falta `SEED_ALLOW_REMOTE=1` y `SEED_CONFIRM_TARGET` con el destino, a propósito. Las migraciones de prueba y producción las aplica una persona, a mano, por el pooler en modo sesión (`docs/deployment.md`); nunca el CI ni el seed. `SEED_ALLOW_REMOTE=1` va solo en la terminal de quien corre el seed, nunca en Render ni en Vercel.

- **Esquema:** `src/db/schema/`, con un archivo por área. Después de cambiarlo, `npm run db:generate -- --name <qué-cambia>` genera la migración (con confirmación, ver `.agents/rules/migrations.md`) y `npm run db:check` verifica que el esquema y las migraciones coincidan. Nunca `drizzle-kit push`.
- **Datos de demo (`npm run db:seed`, #104):** 30 comercios ficticios de Corrientes capital (6 por tipo) con menú, horarios y recompensas, 42 personas y su historial: ~1.070 visitas con sus sellos, canjes, ~390 reseñas (con fotos, respuestas y denuncias) y favoritos. Es determinista (semilla fija, ids fijos, fechas relativas a ahora) y se carga en una transacción que verifica las reglas de negocio antes de confirmar. El detalle está en `docs/plans/104-demo-seed.md`.
- **Cuentas de demo** (catálogo completo con roles, comercios y qué probar: `docs/demo-data.md`): todos los emails terminan en `@cartio-demo.invalid`. Las de los guiones son `ana@` (clienta), `bruno@` (empleado de los comercios A y B), `carla@` (dueña del comercio A) y `admin@`; el resto es `nombre.apellido@`. Todas usan `DEMO_SEED_PASSWORD`, salvo el admin, que usa `ADMIN_SEED_PASSWORD` (en local, si falta, cae en la de demo; en una base remota es obligatoria y distinta).
- **pgAdmin:** http://127.0.0.1:5050. El servidor "Cartio local" ya aparece registrado; la primera vez pide la contraseña de la base (`cartio`).

### pgAdmin en modo escritorio

`docker-compose.yml` arranca pgAdmin con dos variables:

- **`PGADMIN_CONFIG_SERVER_MODE: 'False'`:** modo escritorio en lugar de servidor.
  - En modo servidor, el de la imagen por defecto, pgAdmin es multiusuario: pide login y cada usuario guarda sus propios servidores.
  - En modo escritorio hay un solo usuario interno (`pgadmin4@pgadmin.org`) y no hay login.
  - `servers.json` se carga en el usuario por defecto, que en este modo es el interno. Por eso "Cartio local" aparece sin configurar nada.
- **`PGADMIN_CONFIG_MASTER_PASSWORD_REQUIRED: 'False'`:** sin contraseña maestra.
  - pgAdmin la usa para cifrar las contraseñas guardadas con "Save password" y la pide cada vez que se abre.
  - Sin ella, las contraseñas guardadas quedan protegidas con una clave interna.

**Riesgo:** sin login, cualquiera que llegue al puerto 5050 entra a pgAdmin con acceso a la base. Es aceptable porque:
- el puerto se publica solo en `127.0.0.1`, así que solo la propia máquina llega a él, aunque estés en una red compartida;
- las credenciales son de ejemplo y la base tiene solo datos de demo.

Nunca se usa así en un pgAdmin expuesto en un servidor.

`PGADMIN_DEFAULT_EMAIL` y `PGADMIN_DEFAULT_PASSWORD` ya no sirven para entrar, pero la imagen los pide para arrancar.

## Tests

### Menú del comercio

- `GET /api/v1/merchants/:slug/menu` devuelve el menú ordenado de un comercio activo; los productos agotados siguen visibles y los archivados se excluyen.
- El dueño verificado administra categorías y productos bajo `/api/v1/merchants/:merchantId/menu`, incluyendo orden, disponibilidad y archivo.
- Las fotos se cargan con una URL firmada y se confirman por producto; la API valida el objeto antes de guardar su ruta.
- Archivar un producto desactiva sus recompensas activas dentro de la misma transacción y conserva los canjes pendientes (RN-26).

Los tests unitarios corren con Vitest y Supertest sin abrir puertos. La suite de integración usa Testcontainers y construye una imagen efímera desde `docker/db/Dockerfile`; necesitás Docker Desktop (o un daemon Docker compatible) iniciado.

```bash
npm test                         # scripts del repo, unitarios e integración
npm run test:unit -w apps/api    # solo API unitaria
npm run test:integration -w apps/api
```

La suite de integración nunca carga `.env`, no usa la base local ni ejecuta el seed. Al comenzar construye/arranca PostgreSQL con PostGIS y pgvector, crea una base aislada, aplica las migraciones una vez y corre las pruebas en serie. Entre casos limpia las tablas de la base efímera con `TRUNCATE ... RESTART IDENTITY CASCADE`; al terminar cierra el pool y elimina el contenedor. Si falla antes de iniciar, revisá que Docker esté disponible y que el daemon pueda construir la imagen.
