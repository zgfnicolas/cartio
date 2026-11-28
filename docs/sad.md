# Arquitectura — Cartio

## 1. Objetivos de calidad

1. **Seguridad:** sellos imposibles de falsificar y datos de cada usuario aislados (RNF-01, RNF-02).
2. **Mantenibilidad:** 4 personas, 3 semanas; código predecible, con una estructura que se repite en cada módulo.
3. **Usabilidad móvil:** la app se usa parado en la caja de un comercio (RNF-03, RNF-05, RNF-06).

## 2. Restricciones

- Entrega en 3 semanas; equipo de 4 personas (2 back, 2 front).
- Solo servicios en su capa gratuita; sin dominio propio.
- TypeScript en todo el stack; Node 26 LTS.
- Datos de demo ficticios.

## 3. Contexto (C4 nivel 1)

```mermaid
flowchart LR
  Cliente([Cliente]) --> Cartio[Cartio]
  Empleado([Empleado]) --> Cartio
  Dueno([Dueño]) --> Cartio
  Admin([Administrador]) --> Cartio
  Cartio --> Groq[Groq: LLM]
  Cartio --> Gmail[Gmail SMTP: correos]
  Cartio --> OSM[OpenStreetMap: mapas]
  Cliente -. enlace .-> GMaps[Google Maps]
```

## 4. Estrategia de solución

- Monolito modular: una API REST con arquitectura en capas por módulo, y una PWA en React.
- PostgreSQL como única base de datos: relacional, con PostGIS para distancias y pgvector para la búsqueda semántica.
- Monorepo con workspaces de npm y esquemas Zod compartidos entre front y back.
- Sin tareas en segundo plano: todo lo que vence se calcula al consultar.

## 5. Contenedores (C4 nivel 2)

```mermaid
flowchart LR
  Navegador([Celular o tablet]) -->|HTTPS| Web[Web: React + Vite en Vercel]
  Web -->|/api/* reescrito por Vercel| API[API: Express en Render]
  API --> DB[(PostgreSQL + PostGIS + pgvector en Supabase)]
  API --> Storage[(Supabase Storage: imágenes)]
  API --> Groq[Groq API]
  API --> SMTP[Gmail SMTP]
  Navegador -->|subida con URL firmada| Storage
```

| Contenedor | Tecnología | Responsabilidad |
|---|---|---|
| Web | React, Vite, Tailwind CSS, shadcn/ui, TanStack Query, Leaflet | Interfaz del cliente, del comercio y del admin; PWA |
| API | Node 26, Express 5, Drizzle ORM, Zod | Reglas de negocio, autenticación, autorización, agente de IA, embeddings locales |
| Base de datos | PostgreSQL 17 con PostGIS y pgvector (Supabase) | Persistencia, distancias y búsqueda por similitud |
| Archivos | Supabase Storage | Logos, portadas y fotos de reseñas |

### Estructura de la API

Cada módulo (`auth`, `merchants`, `menu`, `stamps`, `redemptions`, `reviews`, `assistant`, `admin`; los nombres salen de GLOSSARY.md) tiene rutas, controlador, servicio y repositorio. Las dependencias van solo hacia abajo y los módulos se comunican por sus servicios. Los servicios reciben sus dependencias por funciones fábrica, así se testean con repositorios falsos y un reloj controlado.

## 6. Conceptos transversales

- **API:** REST en `/api/v1`, contrato OpenAPI 3.1 generado desde Zod y publicado en `/api/docs` con `@asteasolutions/zod-to-openapi`. Las rutas y los recursos van en inglés (`/api/v1/merchants`, `/api/v1/visits`). La web tipa sus llamadas con los mismos esquemas Zod de `packages/shared`, sin generar tipos (ADR 0011).
- **Autenticación:** email y contraseña con argon2id. Access token JWT de 15 min en memoria del front; refresh token opaco en cookie `HttpOnly; Secure; SameSite=Strict`, rotado en cada uso y hasheado en `sesiones`. Si se reutiliza un refresh, se revocan todas las sesiones del usuario.
- **Autorización:** middlewares declarativos por ruta (`requireAuth`, `requireRole`, `requireMembership`), denegar por defecto. Matriz en [roles.md](roles.md).
- **Mismo dominio:** Vercel reenvía `/api/*` a Render, así la cookie es del propio sitio y no hace falta CORS en producción.
- **Errores:** RFC 9457 (`application/problem+json`) desde un único middleware; los servicios lanzan errores de dominio.
- **Validación:** Zod en cuerpo, parámetros, query y variables de entorno.
- **Idempotencia:** `POST` de visitas y canjes aceptan `Idempotency-Key`.
- **Caché:** `Cache-Control: no-store` en toda respuesta con datos de un usuario.
- **Zona horaria:** fechas en UTC; reglas de "día" con el día de negocio en `America/Argentina/Buenos_Aires` (variable `BUSINESS_TZ`, RN-40).
- **Logs:** JSON con `pino`, un `X-Request-Id` por pedido, sin contraseñas ni tokens.
- **Asistente de IA:** LLM de Groq con herramientas de solo lectura (`search_menu_items`, `search_merchants`, `search_reviews`, `get_merchant`); embeddings con `multilingual-e5-small` en el proceso de la API (modelo asimétrico: las preguntas se embeben con el prefijo `query: ` y los productos y reseñas con `passage: `; sin prefijos la búsqueda empeora sin dar error); búsqueda por similitud con pgvector y orden por puntaje ajustado (RN-15).
- **Cierre ordenado:** al recibir `SIGTERM` se terminan los pedidos en curso y se cierra el pool de la base.

### La cámara y el GPS

El navegador solo permite la cámara (lector de QR) y la ubicación en contextos seguros: HTTPS o `localhost`. Para probar desde un celular contra el servidor de desarrollo, Vite corre con `@vitejs/plugin-basic-ssl`; la alternativa es probar sobre las vistas previas de Vercel. La ubicación se pide solo después de explicar para qué se usa, y la app funciona sin ella.

## 7. Riesgos y deuda técnica

- **API dormida:** el plan gratuito de Render la apaga tras 15 min sin tráfico y tarda hasta un minuto en volver. Mitigación: despertarla antes de la demo.
- **Base pausada:** Supabase pausa el proyecto gratuito tras una semana con poca actividad. Mitigación: entrar al panel y correr el seed el día anterior.
- **Límites de Groq:** el plan gratuito limita consultas por minuto y por día. Mitigación: límite de 20 consultas por usuario y proveedor intercambiable por variables de entorno.
- **QR del local siempre visible:** si alguien lo deja fijo en pantalla, se pierde la garantía de compra. Mitigación: el QR solo aparece al tocar "Cobrar con sello" y muere con el primer escaneo.

Decisiones de arquitectura: ver [adr/](adr/).
