# Docker para el desarrollo de Cartio

## Decisiones del compose actual
| Decisión | Por qué |
|---|---|
| Puertos publicados solo en `127.0.0.1` (base, pgAdmin y Mailpit) | Las credenciales son de ejemplo. En una red compartida (la facultad, un bar), un puerto abierto en todas las interfaces deja entrar a cualquiera, y Docker publica saltando el firewall del sistema. Un puerto nuevo sigue la misma regla |
| Versiones fijas (`dpage/pgadmin4:9.13`, `axllent/mailpit:v1.34`) | Sin tag, cada `docker compose pull` puede traer otra versión y romper sin aviso. Se actualizan a mano o con Dependabot, revisando las notas de la versión (Mailpit publica parches de seguridad) |
| `postgis/postgis:17-3.7` fijado por tag | Los tags `17-3.5` y `17-3.6` quedaron congelados; `17-3.7` (Debian trixie) es el que recibe parches. Pasar de una versión de PostGIS a otra en el mismo volumen exige recrearlo (`down -v` + migrate + seed). La versión de Supabase se confirma con `SELECT extversion FROM pg_extension WHERE extname = 'postgis'` (docs/stack.md) |
| Volumen en `/var/lib/postgresql/data` | Correcto para PostgreSQL 17. En las imágenes de la 18, el layout cambió a `/var/lib/postgresql`: revisarlo al subir de versión mayor |

## La imagen de la base
```dockerfile
# docker/db/Dockerfile — la versión mayor tiene que ser la de Supabase
FROM postgis/postgis:17-3.7
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-17-pgvector \
 && rm -rf /var/lib/apt/lists/*
```
- `update` e `install` en la misma capa, `--no-install-recommends` y limpieza en la misma capa: ya está así.
- Después de cambiar la imagen, `docker compose build db` y `docker compose up -d db`.
- Al actualizar PostGIS o pgvector: `SELECT postgis_extensions_upgrade();` y `ALTER EXTENSION vector UPDATE;` en la base local, y verificar que Supabase tenga una versión compatible.
- Subir de versión mayor de PostgreSQL (17 → 18) no se hace cambiando el tag sobre el mismo volumen: los datos no son compatibles. En local alcanza con `down -v` + migrate + seed. Igual se coordina con la versión de Supabase.

## Volúmenes y reseteo
- `pgdata` guarda la base local entre reinicios.
- Recrear todo desde cero: `docker compose down -v && docker compose up -d && npm run db:migrate && npm run db:seed`. Avisá antes: borra los datos locales.
- Nada del código va en un bind mount: la API corre en el host con `npm run dev`, no dentro del compose.

## Healthchecks y orden de arranque
- `db` tiene `pg_isready` como healthcheck y `pgadmin` espera a que esté sano: está bien.
- `depends_on` solo ordena el arranque. La API igual tiene que reintentar la conexión si la base todavía no está lista o se reinicia.

## Mailpit
- La API manda por SMTP a `localhost:1025` (`.env.example`) y los correos se ven en http://localhost:8025.
- Si "no llegan los mails": revisá que `mailpit` esté corriendo (`docker compose ps`), que `SMTP_HOST` y `SMTP_PORT` sean `localhost` y `1025`, y que no haya otro proceso usando el puerto.

## Testcontainers
```ts
// test/base.ts — la misma imagen que el compose
const contenedor = await new GenericContainer(
  await GenericContainer.fromDockerfile("docker/db").build("cartio-db-test", { deleteOnExit: false }),
)
  .withEnvironment({ POSTGRES_USER: "test", POSTGRES_PASSWORD: "test", POSTGRES_DB: "test" })
  .withExposedPorts(5432)
  .withWaitStrategy(Wait.forHealthCheck())   // o forLogMessage("database system is ready to accept connections", 2)
  .start();
```
Adaptá el ejemplo a la versión de Testcontainers que use el proyecto y a su forma de construir imágenes. Después: migraciones sobre la base de test y la suite.

## Problemas frecuentes
| Síntoma | Causa probable |
|---|---|
| `port is already allocated` en 5432 | Hay un PostgreSQL instalado en la máquina: frenalo, o mapeá otro puerto en un `compose.override.yaml` personal (sin commitear) |
| `extension "vector" is not available` | La base se creó con otra imagen: `docker compose build db` y recrear el contenedor |
| La API no conecta recién levantado | La base no terminó de arrancar: esperá al healthcheck o reintentá |
| Disco lleno | Imágenes y caché viejas: `docker system df` y `docker image prune` / `docker builder prune` |
