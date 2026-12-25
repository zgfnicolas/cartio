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
- [Despliegue y entornos](docs/deployment.md)
- [Datos de demo](docs/demo-data.md)
- [Guion de la demo](docs/demo-script.md)
- [Roadmap](docs/roadmap.md)
- [Cómo contribuir](CONTRIBUTING.md)

## Estado

MVP completo y desplegado, en versión beta: la última publicada es `v0.2.0-beta.6` (20/12/2026). Lo que cambió en cada versión está en el [CHANGELOG](CHANGELOG.md) y lo que sigue, en el [roadmap](docs/roadmap.md).

- **Producción:** https://cartio-ar.vercel.app (web en Vercel, API en Render y base en Supabase, todo en planes gratuitos).
- **Prueba:** https://cartio-dev.vercel.app, que sigue a la rama `develop`.
- **Demo:** los datos son ficticios (30 comercios de Corrientes capital, con menús, sellos y reseñas). Con el acceso rápido habilitado, `/demo` entra en un clic como cliente, dueño de comercio o empleado (Modo caja); el administrador entra solo con su contraseña. Los usuarios de demo y qué probar con cada uno están en [docs/demo-data.md](docs/demo-data.md), y el recorrido completo, en [docs/demo-script.md](docs/demo-script.md).
- **Servidor y navegador:** los listados y la ficha se piden en el servidor, las rutas con sesión se protegen en `proxy.ts` y los formularios públicos usan Server Actions con `useActionState`; las pantallas con sesión corren en el navegador porque el access token vive en memoria. Detalle y números en [apps/web/README.md](apps/web/README.md#qué-corre-en-el-servidor-y-qué-en-el-navegador).
- **Primera carga:** la API en el plan gratuito de Render se duerme sin uso y puede tardar cerca de un minuto en despertar. Mientras tanto, la web avisa y reintenta sola; si no carga, esperá unos segundos y recargá.

Está implementado todo el alcance del MVP ([docs/prd.md](docs/prd.md) › Alcance): registro e inicio de sesión, listado y mapa con filtros, ficha y menú, sellos con los dos QR, recompensas y canjes, reseñas con fotos, asistente de IA, panel del comercio con Modo caja y métricas, y administración. Queda pendiente el CI en GitHub Actions (#105): hoy las verificaciones corren en local con los hooks de husky.

## Licencia

MIT — ver [LICENSE](LICENSE)
