# Cartio

Cartio reúne los menús de restaurantes, cafeterías, heladerías, comida rápida y panaderías en una sola app, con un cartón de sellos virtual por comercio, reseñas verificadas y un asistente de IA que recomienda dónde comer a partir de esas reseñas. Proyecto final de curso, sin fines comerciales.

## Funcionalidades principales

- Listado y mapa de comercios con filtros (cercanía, puntuación, tipo, abierto ahora, rango de precio y etiquetas), visibles sin cuenta
- Ficha del comercio con menú, puntuación, horarios y enlace a Google Maps; favoritos
- Sellos por visita: el cliente muestra su QR o escanea el QR rotativo del comercio
- Recompensas canjeables con los sellos (un producto de regalo; los sellos vencen a los 180 días por defecto)
- Reseñas detalladas con fotos, solo de visitas verificadas, con respuestas del dueño y moderación
- Asistente de IA: "¿Dónde se come el mejor asado?"
- Panel del comercio: perfil, menú, recompensas, empleados, modo caja y métricas

## Stack

Frontend: Next.js (App Router) + React + TypeScript, Tailwind CSS + shadcn/ui, Leaflet · Backend: Node 26 + Express 5 + TypeScript, Drizzle ORM · Base de datos: PostgreSQL con PostGIS y pgvector · IA: Groq + embeddings locales con Transformers.js · Despliegue: Vercel, Render y Supabase (planes gratuitos) · Mails: Mailjet

## Inicio rápido

Requisitos: Node 26 (`nvm use`), Docker.

```bash
git clone <url-del-repo> cartio
cd cartio
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env
docker compose up -d          # PostgreSQL + pgAdmin + Mailpit
npm ci
npm run db:migrate
npm run db:seed
npm run dev                   # web en http://localhost:5173, API en http://localhost:3000
```

- pgAdmin: http://localhost:5050 · Mailpit (correos de desarrollo): http://localhost:8025

## Documentación

- [Requisitos del producto](docs/prd.md)
- [Roles y permisos](docs/roles.md)
- [Reglas de negocio](docs/business_rules.md)
- [Arquitectura](docs/sad.md)
- [Modelo de datos](docs/data_model.md)
- [Glosario](GLOSSARY.md)
- [Librerías y versiones](docs/stack.md)
- [Sistema de diseño](docs/design.md)
- [Decisiones de arquitectura](docs/adr/)
- [Producto (PRD)](docs/prd.md)
- [Despliegue y entornos](docs/deployment.md)
- [Guion de la demo](docs/demo-script.md)
- [Roadmap](docs/roadmap.md)
- [Cómo contribuir](CONTRIBUTING.md)

## Estado

En armado: hoy el repositorio tiene la documentación, la configuración y la base de datos de desarrollo con su esquema. Las apps se construyen siguiendo [docs/plans/2026-11-30_project-foundation.md](docs/plans/2026-11-30_project-foundation.md). Ya funcionan `docker compose up -d` y los scripts `db:*`; `npm run dev`, `npm test`, `npm run lint` y `npm run typecheck` llegan con su fase 1.

## Licencia

MIT — ver [LICENSE](LICENSE)
