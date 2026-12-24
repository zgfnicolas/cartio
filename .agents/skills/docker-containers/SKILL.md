---
name: docker-containers
description: Docker en Cartio — el docker-compose.yml de desarrollo (PostgreSQL con PostGIS y pgvector desde la imagen propia de docker/db, pgAdmin y Mailpit), la imagen de la base alineada con la versión de Supabase, puertos publicados solo en 127.0.0.1, versiones fijas, healthchecks, volúmenes y cómo resetearlos sin perder datos por accidente, uso de la misma imagen en Testcontainers, y la referencia de hardening (multi-stage, no root, señales, secretos, escaneo) por si algún día la API se publica como imagen. Usala siempre que toques docker-compose.yml, docker/db/Dockerfile, los servicios locales, Testcontainers, un problema de "no levanta la base" o "no llegan los mails", o se hable de contenerizar la API, aunque el pedido solo diga "docker", "compose", "pgAdmin" o "Mailpit".
---

# Docker en Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `CONTRIBUTING.md` (entorno de desarrollo) y los ADR 0002 y 0005.

**Prioridades:** seguridad → reproducibilidad → correctitud operativa → simplicidad.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Para qué se usa | **Solo desarrollo y tests.** En producción, la API corre en Render (sin Docker propio), la web en Vercel y la base en Supabase (ADR 0005) |
| Servicios | `db` (imagen propia de `docker/db/`: `postgis/postgis:17-3.7` + `postgresql-17-pgvector`), `pgadmin` (`:5050`), `mailpit` (UI `:8025`, SMTP `:1025`) |
| Arranque | `docker compose up -d`, después `npm run db:migrate && npm run db:seed` |
| Credenciales | De ejemplo y solo locales (`cartio`/`cartio`, pgAdmin `admin@example.com`). Nunca se reutilizan en Supabase |

## 1. Reglas duras
- Cambiar `docker-compose.yml` o `docker/db/Dockerfile` afecta a todo el equipo: proponé el cambio y esperá confirmación.
- La versión mayor de PostgreSQL de la imagen local es la misma que la de Supabase (lo dice el propio Dockerfile). PostGIS y pgvector, lo más cerca posible.
- Los tests de integración (Testcontainers) usan **la misma imagen** de `docker/db/`.
- Nada de secretos reales en el compose ni en la imagen: la clave del proveedor de IA (`LLM_API_KEY`; `GROQ_API_KEY` y `OPENROUTER_API_KEY` son solo del eval), Supabase y Mailjet viven en `apps/api/.env`, que no se toca (AGENTS.md).
- `docker compose down -v` borra el volumen de la base local: antes de sugerirlo, avisá que se pierden los datos (se recuperan con migrate + seed).

## 2. Referencias
| Archivo | Cuándo |
|---|---|
| [references/development.md](references/development.md) | Mejoras recomendadas al compose actual, la imagen de la base, volúmenes, healthchecks, Mailpit, Testcontainers, problemas frecuentes |
| [references/if-an-image-is-published.md](references/if-an-image-is-published.md) | Solo si se decide desplegar la API como imagen (Render admite Docker): Dockerfile multi-stage para Node 26, no root, señales, secretos, escaneo, antipatrones |
