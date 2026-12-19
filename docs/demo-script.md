# Guion de la demo

Demo de 5 minutos sobre el entorno de **producción**. Cumple la métrica de éxito de [prd.md](prd.md) § 8. Es también el recorrido del E2E con Playwright de la semana 3.

## Dispositivos

| Dispositivo | Quién | Para qué |
|---|---|---|
| Celular Android (Chrome) | Cliente | Descubrimiento, QR del cliente, canje, reseña y asistente |
| iPhone (Safari) | Cliente | Escanear el QR del comercio, para mostrar que funciona en iOS |
| Tablet o celular | Empleada o empleado en **Modo caja** | Escanear el QR del cliente, mostrar el QR del comercio y entregar el canje |

Todos con la PWA instalada desde la URL de producción.

## Estado inicial (seed de demo)

- 15 comercios activos, con los 5 tipos, menú, horarios, recompensas y ubicación en Corrientes capital.
- 20 clientes con el email verificado y unas 200 reseñas publicadas que cumplen las reglas (RN-10 a RN-13).
- Al menos 2 comercios con menos de 3 reseñas, que se muestran como "Nuevo".
- **Ana**, la clienta de la demo:
  - **Café Aurora** (comercio A): le falta **un sello** para su recompensa, un café de regalo por 10 sellos.
  - **Parrilla El Fogón** (comercio B): no tiene visitas hoy.
  - No tiene visitas de hoy en ningún comercio (RN-02).
- **Bruno**, empleado del comercio A y del comercio B.
- **Carla**, dueña del comercio A, con su sesión en la tablet (otra pestaña) para mostrar las métricas.
- Horarios del seed de 00:00 a 00:00 (24 h) en los comercios del guion, así "abierto ahora" funciona a cualquier hora de la demo.
- Todas las cuentas con emails `.invalid`. Clientes y empleados usan `DEMO_SEED_PASSWORD`, y el admin, `ADMIN_SEED_PASSWORD` (`docs/deployment.md`).
- Un comercio con un asado muy bien reseñado, para la pregunta al asistente.

## Antes de empezar

1. **El día anterior:** revisar en el panel de Supabase que el proyecto no esté pausado.
2. **15 minutos antes:** abrir `/api/health/ready` en la URL de producción y esperar el 200. Así se despierta la API, que puede tardar un minuto. **No correr el seed.**
3. Iniciar sesión en los tres dispositivos: Ana en los dos celulares y Bruno en la tablet.
4. Activar la ubicación en el iPhone y estar a menos de 150 m de la ubicación cargada del comercio B. En el seed, el comercio B queda a 43 m de Devlights (Junín 1250) y el comercio A, a 87 m. Si la demo es en otro lugar, se cambian las coordenadas de `DEMO_VENUE` y de los dos comercios en `apps/api/src/db/seed/catalog/merchants.ts` y se recarga el seed (`docs/deployment.md` › Seed).
5. Probar una pregunta al asistente desde otro dispositivo y esperar un minuto (límite de Groq).

## Recorrido (5 minutos)

| Tiempo | Paso | Qué se muestra | Reglas |
|---|---|---|---|
| 0:00 | En el Android, Ana abre el listado, filtra "Cafetería" + "Abierto ahora" + "≥ 4 estrellas" y abre el mapa | Descubrimiento sin cuenta, filtros y mapa | RN-14, RN-15, RN-41 |
| 0:45 | Abre la ficha del comercio A | Menú, Puntuación, horarios y reseñas con fotos | — |
| 1:15 | Muestra su QR; Bruno lo escanea en la tablet y confirma | QR del cliente: el sello se suma y completa los 10 | RN-01, RN-03 |
| 1:45 | Bruno vuelve a escanear el QR de Ana en el mismo comercio | Rechazo en la caja: "Este cliente ya sumó el sello de hoy" | RN-02 |
| 2:00 | Ana pide el canje del café y muestra el código; Bruno lo ingresa en la caja y lo entrega | Canje en dos pasos: los sellos se descuentan al entregar | RN-07, RN-09 |
| 2:45 | En la tablet, Bruno toca "Cobrar con sello" en el comercio B; Ana escanea con el iPhone | QR del comercio con geocerca: la tablet muestra "Sello sumado" | RN-04 |
| 3:15 | Ana deja una reseña de la visita al comercio A con un producto, texto y una foto | Reseña verificada | RN-10, RN-11, RN-17 |
| 4:00 | Ana pregunta al asistente "¿Dónde se come el mejor asado?" | Respuesta con comercios reales, enlaces y puntajes | RN-30, RN-31 |
| 4:45 | Cierre: Carla abre el panel del comercio A con las métricas | Visitas y canjes del día | — |

## Qué cubre el E2E y qué es manual

El E2E con Playwright de la semana 3 recorre el mismo guion contra el entorno local, con el seed de demo:
- **Personas:** Ana, Bruno y Carla son tres contextos de navegador distintos.
- **QR:** el E2E no usa la cámara. Lee el token del QR que muestra la pantalla y lo envía como lo haría el lector.
- **Ubicación:** se simula con `context.setGeolocation`, a menos de 150 m del comercio B y también lejos, para el rechazo.
- **Asistente:** en el E2E, Groq se reemplaza por un doble que devuelve una respuesta fija. El asistente real se prueba aparte, con la lista fija de 20 preguntas (RNF-04).
- **Accesibilidad:** `@axe-core/playwright` corre en cada pantalla del recorrido (RNF-05).
- **Manual:** los dos celulares reales (Android e iPhone), la cámara y el GPS reales se prueban solo en el ensayo de la demo, sobre producción.

Si se recorta una funcionalidad (`docs/roadmap.md`), el guion y el E2E se ajustan en el mismo cambio. Sin métricas, el cierre es el cartón de Ana con el sello del comercio B. Sin fotos, la reseña del 3:15 va sin foto.

## Si algo falla

| Problema | Qué hacer |
|---|---|
| "Estamos despertando el servidor…" | Esperar hasta un minuto y medio: la API está arrancando (RNF-10) |
| El iPhone no tiene buena precisión de GPS | Mostrar el mensaje de RN-04 y usar el QR del cliente en el Android |
| El asistente responde "está ocupado" | Esperar un minuto (límite de Groq) y repetir |
| La base está pausada | Reanudarla desde el panel de Supabase; tarda unos minutos |
