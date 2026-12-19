# Plan: devolución de la corrección del curso

Fecha: 2026-12-19 · Estado: Propuesto

Plan general, como el de `2026-11-30_project-foundation.md`. Cada fase se trabaja como un ticket propio: un issue, una rama y un PR hacia `develop`. Los números de issue se completan al crearlos.

## Devolución recibida

1. **Deploy de la API:** al corregir, Render devolvía 502 y la app no cargaba los comercios.
2. **Patrones de Next.js:** casi todo es `"use client"` y los datos se piden desde el navegador. El requisito pedía listados desde Server Components y formularios con Server Actions y `useActionState`.
3. **Rutas protegidas:** hoy se protegen en el cliente (`RequireSession`). En clase se vio resolverlo en el servidor con `proxy.ts` o `redirect`.
4. **README:** la sección "Estado" sigue diciendo que el proyecto está en armado.

## Diagnóstico

- **(1)** La web ya reintenta los `GET` ante 502, 503 y 504 durante 45 s (`apps/web/src/lib/api/retry.ts`). Un 502 que persiste indica que la API no levanta o que tarda más de 45 s en despertar, no un corte puntual. Hipótesis, en orden:
  - falta de memoria al arrancar: desde #266 el modelo de embeddings se carga al iniciar. El pico medido fue de 436 MB de 512 (`docs/deployment.md`), antes de #275 y #276;
  - el arranque en frío supera los 45 s;
  - Supabase pausado por una semana sin actividad (daría 503 en `/ready`, pero conviene descartarlo).
- **(2) y (3)** Lo que señala la corrección es la decisión del ADR 0013 y de `.agents/rules/web.md`, que tenía motivos:
  - con Render dormido, el render en el servidor deja la página en blanco;
  - los límites por IP verían la IP de Vercel;
  - "sin Server Actions" era una mitigación frente a las vulnerabilidades de RSC;
  - la cookie de refresh tiene `Path=/api/v1/auth`, así que el servidor de Next no la ve.

  Para cumplir sin perder esas protecciones, la propuesta es **híbrida** y se registra en un ADR nuevo, el 0014, que reemplaza las partes afectadas del 0013.

## Decisiones (a confirmar antes de la Fase 3)

- **D1. Protección de rutas optimista en `proxy.ts`.** La API emite, junto con la cookie de refresh, una cookie indicadora sin secretos:
  - nombre `__Host-cartio-session`, valor `1`, atributos `HttpOnly; Secure; SameSite=Lax; Path=/`;
  - misma duración que la sesión;
  - se borra en el logout, en la baja y cuando falla el refresh.

  `proxy.ts` redirige a `/ingresar?next=<ruta>` si falta, en las rutas con sesión. Es el chequeo optimista que recomienda la documentación de Next. La autorización real sigue en la API, y `RequireSession` queda para el rol y la sesión vencida. **Descartado:** pasar la cookie de refresh a `Path=/`, porque expone el token en cada pedido de página y rompe el ADR 0004.
- **D2. Listados públicos desde Server Components, con respaldo en el cliente.** `/` y `/comercios/[slug]` piden la primera carga en el servidor:
  - van directo a Render con `API_ORIGIN` y `X-Proxy-Secret`;
  - tienen un tope de 2,5 s;
  - le pasan los datos a TanStack Query con `HydrationBoundary`.

  Si la API no responde a tiempo, la pantalla sigue como hoy: pide los datos desde el navegador con el aviso de RNF-10. "Cerca tuyo", el mapa y las pantallas con sesión siguen en el cliente.
- **D3. Server Action con `useActionState` en `/sumar-comercio`.** Es un formulario público, sin sesión y sin cookies:
  - la acción valida con `merchantOnboardingRequestSchema` en el servidor y llama a la API;
  - devuelve errores por campo;
  - el formulario funciona sin JavaScript.

  Login, registro y las pantallas con sesión no se pasan a Server Actions: el access token vive en el navegador (ADR 0004).
- **D4. La IP real en los pedidos del servidor de Next.** El límite de 3 solicitudes por hora por IP de `/sumar-comercio` y los límites generales no pueden ver la IP de Vercel. Hay que verificar cómo llega `X-Forwarded-For` con `TRUST_PROXY_HOPS` cuando Next llama directo a Render, y reenviar la IP del cliente solo en pedidos con `X-Proxy-Secret` válido.

## Tickets

Spec #298. Fase 1 → #299, Fase 2 → #300, Fase 3 → #301, Fase 4 → #302.

## Diagnóstico medido de la Fase 2 (2026-12-19)

Con la API dormida, el primer pedido por `cartio-ar.vercel.app` tardó 61 s y devolvió 503 en `/api/health/ready`. Con la API despierta, `/api/health/ready` responde 200 en 0,6 s y `/api/v1/merchants` en 0,4 s. El arranque en frío supera los 45 s de `maxTotalMs`, así que la web se rinde antes de que Render despierte. Falta confirmar en Render si además hay un pico de memoria al arrancar (Events y Metrics).

## Orden

```
Fase 1 (README) ──► Fase 2 (502 en Render) ──► Fase 3 (rutas en el servidor + ADR 0014) ──► Fase 4 (Server Components y Server Action)
```

La Fase 2 es la más urgente: sin la API, la app publicada no funciona. Va después de la 1 solo porque la 1 lleva minutos.

## Fases

### Fase 1 — README · rama `docs/<n>-estado-del-readme` · Estado: Hecha, falta el PR
- [x] Reescribir "Estado" (`README.md:54`):
  - versión vigente (`v0.2.0-beta.3`) y qué funciona;
  - enlaces a producción, a prueba y a `/demo`;
  - aviso de que Render tarda cerca de un minuto en despertar;
  - enlace al CHANGELOG y al roadmap.
- [x] Revisar el resto del README: se quitó el doble enlace al PRD y se sumó "Datos de demo" a la documentación.
- [x] Verificar: `npm run format:check` no aplica al Markdown; los enlaces relativos apuntan a archivos existentes.

### Fase 2 — 502 en Render · rama `fix/<n>-api-caida-en-render`
- [ ] **Diagnóstico (sin cambios):**
  - Render › `cartio-api` › Events (¿"Ran out of memory"? ¿deploy fallido?), Logs del arranque y Metrics de memoria;
  - `GET https://<web>/api/health/ready` por la URL de Vercel;
  - estado de Supabase producción.
- [ ] **Si es memoria:** `EMBEDDINGS_PRELOAD=false` en producción como arreglo inmediato (variable de Render, con permiso). Después, medir el pico actual y decidir si se carga el modelo de forma diferida o si se baja el pico (por ejemplo, completar los embeddings pendientes de a lotes más chicos).
- [ ] **Si es el arranque en frío:**
  - un ping programado a `/api/health/ready` cada 14 min por la URL de Vercel (workflow de GitHub Actions o cron-job.org, con permiso). Solo producción: dos servicios despiertos todo el mes superan las 750 h gratuitas de Render. De paso mantiene activo Supabase;
  - revisar si `maxTotalMs` (45 s) alcanza o si la pantalla tiene que ofrecer "Reintentar" con un mensaje claro.
- [ ] Documentar en `docs/deployment.md` (memoria actual, ping, runbook del 502) y en el CHANGELOG.
- [ ] Criterio: la app publicada carga los comercios después de 30 min sin uso y después de un deploy.

### Fase 3 — Rutas protegidas en el servidor · rama `feat/<n>-proteccion-de-rutas-en-servidor` · plan mode
- [ ] **ADR 0014** (renderizado en el servidor, Server Actions públicas y protección optimista) con D1–D4, y notas en los ADR 0004 y 0013.
- [ ] Actualizar `.agents/rules/web.md` y correr `npm run agents:sync` (configuración de agentes: con permiso).
- [ ] **API (`auth`):**
  - en `auth-cookie.ts`: `SESSION_HINT_COOKIE_NAME` y sus opciones;
  - `sendSession` (login, demo-login y refresh) la setea; el logout, la baja (`auth-deactivation.controller.ts`) y el refresh fallido la borran;
  - revisar definir contraseña y verificación de email, que cierran sesiones (RN-22);
  - tests HTTP de cada caso.
- [ ] **Web:**
  - lista de prefijos con sesión en `src/lib/routes.ts` (`/mis-sellos`, `/mi-qr`, `/escanear`, `/favoritos`, `/canjes`, `/perfil`, `/resenas/nueva`, `/caja`, `/panel`, `/admin`);
  - `proxy.ts` redirige con `next` validado (solo rutas internas) y mantiene la CSP;
  - tests de `proxy.test.ts`;
  - `session-hint` en `localStorage` queda o se reemplaza por la cookie (decidir en el plan del ticket).
- [ ] Docs: `docs/sad.md` › Sesión en la web y `docs/roles.md` si cambia algo.
- [ ] Verificar: el flujo de login y logout en `cartio-dev` y la cookie en DevTools.

### Fase 4 — Server Components y Server Action · rama `feat/<n>-listados-en-servidor` · plan mode
- [ ] **Cliente de servidor:**
  - `src/lib/api/server-fetch.ts` (`import 'server-only'`), reutilizando el de `merchant-profile/metadata.ts`;
  - `API_ORIGIN`, `X-Proxy-Secret`, tope de 2,5 s, validación con los esquemas de `packages/shared` y `null` ante cualquier falla.
- [ ] **`/`:**
  - `page.tsx` lee `searchParams`, pide la primera página de `GET /merchants` con los filtros de la URL y la hidrata con `HydrationBoundary` en la clave `merchantKeys.list(filters)`;
  - las secciones estáticas de la landing (Hero, "Cómo funciona", banda de comercios) pasan a Server Components; queda en el cliente solo lo que depende de la sesión.
- [ ] **`/comercios/[slug]`:** la ficha se pide en el servidor (sin la caché de 1 h de los metadatos: el menú y los precios cambian) y se hidrata.
- [ ] **`/sumar-comercio`:**
  - Server Action en `app/sumar-comercio/actions.ts` con `useActionState` y estados `idle | error | success`;
  - el prellenado con sesión sigue en el cliente;
  - mantiene los mensajes de error, el foco y la accesibilidad actuales;
  - tests de la acción (validación, 202, 429, 503) y de la pantalla.
- [ ] **D4:** reenviar la IP del cliente y verificarla con un test de la API.
- [ ] Revisar `next.config.ts` (`serverActions.allowedOrigins` si hace falta) y la CSP.
- [ ] Docs: ADR 0014 (aclaraciones), `docs/sad.md`, `docs/screens.md` si cambia el comportamiento, `apps/web/README.md`, CHANGELOG.
- [ ] Verificar:
  - el HTML de `/` trae los comercios sin JavaScript (`curl`);
  - con la API dormida, la página carga y muestra el aviso;
  - Lighthouse sin regresiones.

## Fuera de alcance

- Pasar a Server Components las pantallas con sesión o a Server Actions los formularios con sesión: exigiría que el servidor de Next tenga la sesión (ADR 0004).
- Pasar a Server Components el mapa, el lector de QR, la cámara y el GPS.
- Cambiar el plan de Render o de Supabase.
