# PRD — Cartio

Versión 1.0 · Última actualización: 2026-11-27 · Responsable: Equipo Cartio

## 1. Visión

Que cualquier persona encuentre dónde comer en su ciudad, junte beneficios en todos sus lugares con una sola app y elija a partir de opiniones de gente que de verdad comió ahí.

## 2. Problema

- Los menús de los comercios gastronómicos están dispersos: PDF, fotos en Instagram, cartas en papel.
- Los programas de fidelización son cartones de papel que se pierden, o una app distinta por cada comercio.
- Las reseñas de las plataformas abiertas no garantizan que quien opina haya comprado, y casi nunca dicen qué plato pidió ni cómo estaba.

## 3. Público objetivo

- **Usuario principal:** clientes de restaurantes, cafeterías, heladerías, comida rápida y panaderías de Corrientes capital.
- **Usuario secundario:** dueños y empleados de esos comercios, que cargan su menú, otorgan sellos y entregan recompensas.

## 4. Propuesta de valor

- Un solo lugar para ver menús, ubicación y puntuación, en lista o en mapa.
- Un cartón de sellos por comercio, todos en la misma cuenta, imposible de falsificar.
- Reseñas siempre verificadas, con platos, precios y tiempos de espera.
- Un asistente que responde "¿dónde se come el mejor asado?" con comercios y reseñas reales.

## 5. Alcance

### Incluido en la versión 1 (MVP)

- Registro e inicio de sesión con email y contraseña, con verificación por correo.
- Listado y vista mapa de comercios, con filtros: cercanía, puntuación, tipo, abierto ahora, precio.
- Ficha del comercio con menú, puntuación y enlace a Google Maps.
- Sellos por visita con dos métodos: el cliente muestra su QR o escanea el QR rotativo del local.
- Recompensas y canjes; los sellos vencen a los 6 meses.
- Reseñas verificadas con formulario detallado.
- Asistente de IA sobre menús y reseñas.
- Panel del comercio: perfil, menú, recompensas, empleados, modo caja y métricas básicas.
- Administración: alta de comercios y moderación de denuncias.

### Fuera de alcance

- Pedidos, pagos y reservas.
- Autoregistro de comercios y planes pagos.
- Sellos por monto gastado o por producto.
- Notificaciones push.
- Apps nativas en las tiendas.
- Integración con sistemas de caja (POS).
- Tema oscuro.

## 6. Historias de usuario

| ID | Como... | Quiero... | Para... | Prioridad |
|---|---|---|---|---|
| HU-01 | cliente | registrarme con mi email y verificarlo | tener una cuenta con mis sellos | Alta |
| HU-02 | cliente | ver los comercios cercanos en una lista con filtros | elegir dónde ir | Alta |
| HU-03 | cliente | ver los comercios en un mapa | ubicar lo que tengo cerca | Alta |
| HU-04 | cliente | ver la ficha y el menú de un comercio | decidir qué pedir | Alta |
| HU-05 | cliente | abrir la ubicación en Google Maps | llegar al comercio | Media |
| HU-06 | cliente | mostrar mi QR en la caja | sumar un sello por mi visita | Alta |
| HU-07 | cliente | escanear el QR del local al pagar | sumar un sello por mi visita | Alta |
| HU-08 | cliente | ver mis cartones de sellos | saber cuánto me falta para cada premio | Alta |
| HU-09 | cliente | canjear una recompensa | recibir el premio | Alta |
| HU-10 | cliente | dejar una reseña detallada de mi visita | ayudar a otros a elegir | Alta |
| HU-11 | cliente | preguntarle al asistente dónde comer algo | encontrar la mejor opción sin leer todas las reseñas | Alta |
| HU-12 | empleado | escanear el QR del cliente | confirmar su visita | Alta |
| HU-13 | empleado | mostrar el QR del local al cobrar | que el cliente sume su sello | Alta |
| HU-14 | empleado | ver y entregar los canjes pendientes | darle el premio al cliente | Alta |
| HU-15 | dueño | cargar y editar mi menú | que los clientes lo vean actualizado | Alta |
| HU-16 | dueño | configurar mis recompensas | fidelizar clientes | Alta |
| HU-17 | dueño | invitar y quitar empleados | que operen la caja | Media |
| HU-18 | dueño | responder reseñas | dar mi versión | Baja |
| HU-19 | dueño | ver métricas de visitas, canjes y puntuación | entender cómo me va | Baja |
| HU-20 | administrador | dar de alta un comercio y su dueño | sumar comercios a la plataforma | Alta |
| HU-21 | administrador | revisar las reseñas denunciadas | mantener la calidad del contenido | Baja |

### Criterios de aceptación

**HU-06 — Sumar sello mostrando mi QR**
- Dado un cliente con sesión, cuando abre "Mi QR", entonces ve un QR que se renueva solo y cuyo token vence a los 60 s.
- Dado un QR válido, cuando un empleado del comercio lo escanea y confirma, entonces se registra la visita y se suma un sello (RN-01).
- Dado un cliente que ya sumó una visita hoy en ese comercio, cuando se escanea otro QR suyo, entonces se rechaza con un 409 y el mensaje "Ya sumaste el sello de hoy" (RN-02).
- Dado un token ya usado o vencido, cuando se escanea, entonces se rechaza (RN-03).

**HU-07 — Sumar sello escaneando el QR del local**
- Dado un empleado que tocó "Cobrar con sello", cuando el cliente escanea el QR de la pantalla del local dentro de los 60 s, entonces se suma el sello y el QR desaparece.
- Dado un cliente a más de 150 m del local, cuando escanea el QR, entonces se rechaza (RN-04).
- Dado un cliente que no dio permiso de ubicación, cuando quiere escanear, entonces la app le ofrece mostrar su QR en la caja.

**HU-09 — Canjear recompensa**
- Dado un cliente con sellos suficientes y no vencidos, cuando pide el canje, entonces se crea un canje pendiente con un código válido por 15 min (RN-07).
- Dado un canje pendiente, cuando el empleado lo marca como entregado, entonces se descuentan los sellos más viejos (RN-09).
- Dado un canje que venció sin entregarse, entonces no se descuenta ningún sello.

**HU-10 — Dejar una reseña**
- Dado un cliente con una visita verificada de hace menos de 7 días y sin reseña, cuando completa el formulario, entonces se publica la reseña (RN-10, RN-11, RN-12).
- Dado un cliente sin visita en ese comercio, entonces no ve el botón de reseña y la API rechaza el intento.
- El formulario exige puntuación general, al menos un plato con su puntuación y un texto de 80 caracteres o más.

**HU-11 — Preguntar al asistente**
- Dada la pregunta "¿Dónde se come el mejor asado?", cuando hay reseñas de asado, entonces responde con hasta 3 comercios del sistema, con plato, precio, puntaje, cantidad de reseñas y un enlace a cada ficha.
- Dado que no hay datos para responder, entonces lo dice y no inventa comercios (RN-30).
- Dado un cliente que ya hizo 20 consultas en el día, entonces se rechaza con un 429 (RN-31).

**HU-13 — Mostrar el QR del local**
- Dado un empleado en el modo caja, cuando toca "Cobrar con sello", entonces la pantalla del local muestra un QR de un solo uso con una cuenta regresiva de 60 s.
- Cuando un cliente lo escanea o vence, entonces el QR desaparece.

## 7. Requisitos no funcionales

| ID | Categoría | Requisito |
|---|---|---|
| RNF-01 | Seguridad | Contraseñas con argon2id; access token de 15 min; refresh token rotativo en cookie `HttpOnly` |
| RNF-02 | Seguridad | Toda ruta declara su política de permisos; lo no permitido se niega |
| RNF-03 | Rendimiento | Con la API despierta, las pantallas cargan en menos de 2 s en un celular con 4G |
| RNF-04 | Rendimiento | El asistente de IA empieza a responder en menos de 3 s (streaming) |
| RNF-05 | Accesibilidad | Contraste WCAG 2.1 AA en todos los textos; áreas táctiles de 44 px o más |
| RNF-06 | Compatibilidad | Funciona en las versiones actuales de Chrome para Android y Safari para iOS, como PWA |
| RNF-07 | Costo | Todo el despliegue funciona en planes gratuitos |

## 8. Métricas de éxito (demo)

- Con 15 comercios, 20 clientes y unas 200 reseñas de prueba, en menos de 5 minutos y en un celular, un cliente encuentra un local con filtros, suma un sello por cada método, canjea una recompensa, deja una reseña y recibe una respuesta útil del asistente.

## 9. Supuestos, riesgos y preguntas abiertas

- Los datos son ficticios; no hay comercios reales.
- El plan gratuito de Render apaga la API tras 15 min sin uso: hay que despertarla antes de la demo.
- La consigna del curso puede exigir entregables extra (informe, diagramas, video): pendiente de confirmar.
