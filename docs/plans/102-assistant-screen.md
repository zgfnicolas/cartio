# Plan de implementacion: #102 - Pantalla del asistente

Rama: `feat/102-pantalla-del-asistente` desde `origin/develop` (`9a1794a`,
incluye #101). Spec: #26 (13). PR futuro a `develop` con `Closes #102`.
Estado inicial: pendiente de aprobacion; el OK ya fue recibido.
Estado actual: implementacion terminada y lista para revision; no se hizo commit ni push.

## Objetivo y limites

Un Cliente verificado hace una pregunta independiente desde `/asistente`, ve
el progreso y recibe hasta tres tarjetas de comercios respaldadas por Cartio,
una abstencion o un error recuperable. La pantalla informa antes del envio
que Groq procesa la pregunta. Se implementa solo la web y el minimo ajuste a
su cliente HTTP compartido para consumir SSE; no se modifica la API.

Fuentes: issue #102, spec #26, HU-11, RN-15/RN-22/RN-30/RN-31,
RNF-04/RNF-05/RNF-09/RNF-10, ADR 0006/0011/0013, `docs/screens.md`
(tableros `10a` a `10d` y `10-asistente-desktop`), `docs/design.md`,
`docs/sad.md` y contrato de #101.

## Estado de partida

- #101 esta mergeado en `develop`. `POST /api/v1/assistant/queries`
  acepta `{ question, location? }`, exige Cliente verificado y devuelve
  `200 text/event-stream` o Problem Details antes de abrir el stream.
- `packages/shared/src/assistant.ts` ya valida pregunta, tarjetas y eventos
  `status`, `reply`, `abstention` y `error`. La API envia heartbeats como
  comentarios SSE y exactamente un evento terminal. Las tarjetas y sus
  enlaces se construyen en el servidor.
- `apps/web/src/lib/api/client.ts` valida JSON, aplica el token en memoria y
  renueva la sesion una vez ante 401; `transport.ts` atiende el arranque en
  frio de Render. No existe lectura de `Response.body` para SSE. No usar
  `EventSource` (el pedido es POST con Bearer) ni Vercel AI SDK.
- `RequireSession`, `useCurrentUser`, `EmailVerificationNotice`, `AppShell`
  y `navigationFor` ya resuelven entrada, rol, aviso de email y barras. El
  destino `assistant` existe en `destinations.ts`, pero esta apagado. Los
  tests de la web ya usan Vitest, Testing Library, MSW y `axe-core`.

## Decisiones aprobadas

1. **Streaming honesto.** El backend emite estados `searching`, `generating`
   y `validating`, pero no fragmentos de texto: solo transmite `reply` o
   `abstention` cuando la evidencia fue validada. Mostrar progreso real y
   luego la respuesta completa; no simular escritura token por token ni
   confundir el primer estado con el primer fragmento de respuesta
   (RNF-04, evaluacion #103).
2. **No inventar cuota ni frescura.** Los tableros dibujan `4/20` y una hora
   de consulta, pero la API no expone consumos restantes ni timestamp de los
   datos. Mostrar una nota estatica sobre el limite diario y el estado de
   limite solo cuando la API devuelve `assistant_daily_limit`; no fabricar
   `4/20`, `20/20` ni una hora de actualizacion.
3. **Preguntas independientes.** Conservar la conversacion solo en memoria
   de la pantalla para que parezca un chat mientras esta abierta, sin mandar
   preguntas anteriores a la API ni persistirlas en URL, storage o cache.
   Limpiarla al cerrar sesion o cambiar de cuenta. Los chips de ejemplo son
   preguntas completas, no seguimientos que supongan memoria.
4. **Sin geolocalizacion nueva.** El ticket no pide permiso de ubicacion.
   Enviar solo `{ question }`; no pedir coordenadas ni mostrar distancias si
   el servidor no las devuelve. La cercania con consentimiento previo queda
   para otro ticket.
5. **Abstencion sin inferencias.** Mostrar exactamente
   `abstention.data.message` tras validarlo y sugerir reformular o buscar con
   filtros. No repetir la explicacion inventada de un tablero sobre sushi
   vegano en Palermo: el contrato no la respalda.
6. **Privacidad visible antes de enviar.** Nombrar a Groq y enlazar la
   politica vigente; avisar que no se escriban datos personales. No prometer
   borrado exactamente a los 30 dias: la purga actual ocurre al registrar
   otra consulta. Revisar el texto con el responsable del producto antes de
   habilitar la pantalla.

## Implementacion propuesta

### Transporte y lector SSE

- Agregar un `POST` SSE acotado a `apps/web/src/lib/api/client.ts`,
  reutilizando el envio autenticado, `assistantQueryRequestSchema`, la
  renovacion unica de sesion ante 401 previo al stream y Problem Details
  como `ApiError`. Usar `Accept: text/event-stream`, `cache: 'no-store'` y
  `AbortSignal`; devolver el `Response` sin consumir el `200` como JSON.
  No cambiar las llamadas JSON existentes.
- Desactivar los reintentos automaticos para este POST, incluso ante un
  502/503 del proxy: no se puede saber si ya llego a la API. Si hace falta,
  agregar una opcion acotada al transporte sin alterar sus otros pedidos.
  Esperar a `GET /me` antes de habilitar el envio permite que ese GET
  despierte Render; ante un fallo posterior, reintentar solo por accion del
  usuario.
- Implementar en `apps/web/src/lib/assistant/` un lector sobre
  `ReadableStream.getReader()` y `TextDecoder` incremental: soportar chunks
  que cortan caracteres UTF-8 o separadores SSE, `CRLF`/`LF`, comentarios
  heartbeat y varias lineas `data:`. Limitar el buffer, parsear JSON como
  `unknown` y validar `{ id, event, data }` con
  `assistantStreamEventSchema` de `@cartio/shared`.
- Rechazar `Content-Type` ajeno a SSE, frames invalidos, eventos
  desconocidos, stream sin terminal, mas de un terminal y contenido luego
  del terminal. Cancelar reader y pedido al desmontar o cancelar; no
  mostrar una cancelacion como fallo. Nunca mostrar tarjetas parciales o
  texto libre sin validar.

### Pantalla y experiencia

- Crear `apps/web/app/asistente/page.tsx` con metadata propia y
  `robots: { index: false }`, bajo `RequireSession`; agregar
  `routes.assistant` y encender solo el destino `assistant` en
  `src/lib/navigation/destinations.ts`. El visitante llega desde la barra
  y se redirige al login con `next=/asistente`; el admin no ve el destino.
  La API sigue siendo la autoridad sobre permisos.
- Crear `apps/web/src/components/assistant/` con pantalla, compositor y
  tarjeta de recomendacion. Reutilizar Button, Card, Banner, EmptyState y
  los tokens de `docs/design.md`; seguir el artefacto (burbujas, tarjetas
  y compositor) sin copiar datos ficticios. Una pregunta por vez, validada
  con Zod (2..500 caracteres); retenerla para un reintento manual si falla.
- Usar estado local discriminado para primer uso, espera, fases SSE,
  respuesta, abstencion y error. No guardar respuestas privadas en
  TanStack Query ni en el service worker. Mostrar el aviso global
  `EmailVerificationNotice` y deshabilitar el envio hasta que
  `useCurrentUser` confirme rol Cliente y email verificado; otro rol ve
  una salida al directorio, sin intentar la consulta.
- Mostrar solo campos presentes en `AssistantRecommendationCard`: nombre,
  tipo, producto/precio, puntaje o "Nuevo", cantidad de resenas,
  estado/distancia si el servidor los aporto y enlace interno `href`.
  Las resenas citadas, si se muestran, van como texto plano sin autor;
  nada de HTML inyectado. No calcular datos ni motivos desde la pregunta.
- Seguir la composicion movil de los tableros, con compositor accesible
  por encima de la barra inferior y del teclado, y la columna de lectura
  de escritorio con hasta tres tarjetas. Comprobar reflow a 320 px,
  200 % de zoom, foco y barra segura de la PWA; no tapar footer ni barras.
- Para errores HTTP previos al stream y `error` SSE posterior, usar
  `code`/`status`: limite diario, limite por minuto, consulta en curso,
  email sin verificar, saturacion de Groq
  (`assistant_provider_rate_limited`), servidor dormido, red y respuesta
  invalida. Para saturacion, usar el texto de `docs/screens.md`, con
  Reintentar y la aclaracion de que no se desconto; no afirmarlo ante un
  corte de red cuyo resultado es incierto. Ofrecer "Ver comercios".
- Anunciar cambios de fase en `role="status"` sin leer cada heartbeat ni
  mover el foco repetidamente; anunciar la respuesta una vez y los errores
  en `role="alert"`. Usar un `<h1>`, etiqueta visible "Tu pregunta",
  boton Enviar accesible, links a fichas y teclado. Si alguien lee mensajes
  anteriores, no forzar el scroll al final.

### Pruebas y verificacion

- Tests del lector con stream simulado: cortes arbitrarios, UTF-8 partido,
  `CRLF`, comentarios, evento terminal, error tras progreso, JSON/esquema
  invalidos, doble terminal, EOF prematuro, limite de buffer y cancelacion.
  No llamar a Groq real.
- Tests del cliente SSE: esquema del POST, Bearer, refresh unico ante 401
  previo al stream, Problem Details 429/409/503, `Accept`, `AbortSignal`
  y ausencia de reintento automatico de este POST aun ante error del proxy.
- Tests de la pagina con MSW y chunks controlados: progreso sin respuesta
  inventada, 1..3 tarjetas y links a fichas, abstencion, limite
  diario/minuto, saturacion antes/despues de abrir SSE, fallo de red,
  pregunta retenida al fallar, rol/email, login y cancelacion. `axe-core`
  en primer uso, progreso, respuesta, abstencion y error; pruebas manuales
  de teclado, voz, 320 px y escritorio.
- Al implementar: tests focalizados de web, `npm run lint`,
  `npm run typecheck`, `npm run build` y `npm run format:check`. Antes de
  terminar, `npm test` completo; pedir autorizacion especifica para su
  base efimera de Testcontainers. Sin Groq real salvo aprobacion aparte.

## Fases y cortes de revision

0. **Rama y plan (completado).** Rama desde `origin/develop`; decisiones
   aprobadas antes de implementar.
1. **Transporte SSE (completado).** Cliente autenticado sin reintento
   automatico, refresh unico ante 401 previo al stream, parser acotado y
   tests de transporte/eventos.
2. **Pantalla (completado).** Ruta privada, navegacion, estados, tarjetas,
   aviso de Groq, cancelacion y tests de UI/axe con SSE simulado.
3. **Cierre (documentacion y verificaciones).** Actualizados HU-11 en
   `docs/screens.md`/`docs/DESIGN.md`, el apartado #102 de `docs/sad.md` y
   `CHANGELOG.md`. Tests focalizados, lint, typecheck, build y formato se
   completan antes de la revision. La suite completa `npm test` requiere
   autorizacion especifica para Testcontainers. El chequeo visual manual
   en escritorio y celular queda pendiente si no hay una sesion local que
   permita entrar como Cliente verificado.

## Verificacion ejecutada

- Tests focalizados web: 103 aprobados. `npm test` completo: scripts 90;
  API 855 aprobados y 1 omitido; web 1184; shared 79.
- Pasaron `npm run lint`, `npm run format:check`, `npm run typecheck` y
  `npm run build`. Lint mantiene seis warnings existentes de `<img>` en
  componentes ajenos al ticket.
- Testcontainers uso PostgreSQL efimero para la suite completa; no se
  tocaron Docker Compose ni Supabase. No hubo llamadas reales a Groq.
- Los tests axe cubren primer uso, progreso, respuesta, abstencion y
  errores. La inspeccion manual de teclado y capturas a 320 px/escritorio
  queda para una sesion local autenticada; no se hizo commit ni push.

Fuera de alcance: cambios en `apps/api/`, `packages/shared/` o bases de
datos; endpoint de cuota; texto token por token; historial persistente;
geolocalizacion; modelos, prompt y golden set (#103); dependencias, `.env`,
CI, despliegue y Docker. Si una discrepancia impide cumplir el issue sin
tocar estos limites, detenerse y acordar un ticket separado.
