# PRD — Cartio

Versión 1.1 · Última actualización: 2026-11-30 · Responsable: Equipo Cartio

Los términos en **negrita** están en [GLOSSARY.md](../GLOSSARY.md); las reglas (RN-xx), en [business_rules.md](business_rules.md); los permisos, en [roles.md](roles.md).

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
- Reseñas siempre verificadas, con platos, precios y fotos.
- Un asistente que responde "¿dónde se come el mejor asado?" con comercios y reseñas reales.

## 5. Alcance

### Incluido en la versión 1 (MVP)

- **Cuenta:**
  - registro con email y contraseña, verificación por correo e inicio de sesión;
  - recuperación de contraseña;
  - aceptación de términos y privacidad;
  - **Baja** del usuario.
- **Descubrimiento:**
  - listado y mapa de comercios, visibles sin iniciar sesión;
  - filtros: cercanía, puntuación, tipo, abierto ahora, rango de precio y etiquetas de producto;
  - **Favoritos**.
- **Ficha del comercio:** menú, **Puntuación**, horarios, servicios, medios de pago, reseñas y enlace a Google Maps.
- **Sellos por visita** con el **QR del cliente** o el **QR del comercio**, y su anulación por el dueño. Los sellos vencen a los 180 días por defecto.
- **Recompensas y canjes:** la recompensa es un producto del menú regalado; el canje lleva un código y se puede cancelar.
- **Reseñas verificadas:** formulario detallado, hasta 3 fotos, edición por 48 h, borrado, respuestas del dueño y denuncias.
- **Asistente de IA** sobre menús y reseñas.
- **Panel del comercio:** perfil, imágenes, horarios, menú, recompensas, programa de sellos, empleados, **Modo caja** y métricas (visitas por día, canjes entregados, promedio de reseñas de los últimos 30 días y Puntuación acumulada).
- **Administración:**
  - alta de comercios y dueños;
  - transferencia de dueño;
  - desactivación de comercios;
  - moderación de denuncias.
- **Instalación:** PWA instalable.

### Fuera de alcance

- Pedidos, pagos y reservas.
- Autoregistro automático de comercios y planes pagos (el formulario público `/sumar-comercio` envía la solicitud por mail al equipo administrador para el alta manual, #291).
- Sellos por monto gastado o por producto.
- Recompensas que no sean un producto del menú (descuentos, combos con cantidad).
- Notificaciones push o por mail, salvo los mails de cuenta y el envío de solicitudes de alta desde `/sumar-comercio` (#291).
- Apps nativas en las tiendas.
- Integración con sistemas de caja (POS).
- Tema oscuro.
- Sucursales: cada una es un comercio independiente, con sus propios sellos.
- Feriados y cierres temporales en los horarios.
- Historial persistente de conversaciones con el asistente (hay un contexto corto de la pestaña, solo en memoria: #278, RN-31). Lo único que se guarda, y solo si el cliente lo activa, son sus preferencias y frases cortas sobre sus gustos (HU-28, RN-43).
- Invitaciones de empleados sin cuenta, cambio de email y suspensión de cuentas por el admin.
- Funcionamiento sin conexión.

## 6. Historias de usuario

| ID | Como... | Quiero... | Para... | Prioridad |
|---|---|---|---|---|
| HU-01 | cliente | registrarme con mi email y verificarlo | tener una cuenta con mis sellos | Alta |
| HU-02 | visitante o cliente | ver los comercios en una lista con filtros | elegir dónde ir | Alta |
| HU-03 | visitante o cliente | ver los comercios en un mapa | ubicar lo que tengo cerca | Alta |
| HU-04 | visitante o cliente | ver la ficha y el menú de un comercio | decidir qué pedir | Alta |
| HU-05 | visitante o cliente | abrir la ubicación en Google Maps | llegar al comercio | Media |
| HU-06 | cliente | mostrar mi QR en la caja | sumar un sello por mi visita | Alta |
| HU-07 | cliente | escanear el QR del comercio al pagar | sumar un sello por mi visita | Alta |
| HU-08 | cliente | ver mis cartones de sellos | saber cuánto me falta para cada recompensa | Alta |
| HU-09 | cliente | canjear una recompensa | recibir el producto de regalo | Alta |
| HU-10 | cliente | dejar una reseña detallada de mi visita, con fotos | ayudar a otros a elegir | Alta |
| HU-11 | cliente | preguntarle al asistente dónde comer algo | encontrar la mejor opción sin leer todas las reseñas | Alta |
| HU-12 | empleado | escanear el QR del cliente | confirmar su visita | Alta |
| HU-13 | empleado | mostrar el QR del comercio al cobrar | que el cliente sume su sello | Alta |
| HU-14 | empleado | entregar un canje con el código del cliente | darle su recompensa | Alta |
| HU-15 | dueño | cargar y editar mi menú | que los clientes lo vean actualizado | Alta |
| HU-16 | dueño | configurar mis recompensas y el vencimiento de los sellos | fidelizar clientes | Alta |
| HU-17 | dueño | agregar y quitar empleados | que operen la caja | Media |
| HU-18 | dueño | responder reseñas | dar mi versión | Baja |
| HU-19 | dueño | ver métricas de visitas, canjes y puntuación | entender cómo me va | Baja |
| HU-20 | administrador | dar de alta un comercio y su dueño | sumar comercios a la plataforma | Alta |
| HU-21 | administrador | revisar las reseñas denunciadas | mantener la calidad del contenido | Media |
| HU-22 | cliente | marcar comercios como favoritos | encontrarlos rápido | Media |
| HU-23 | cliente | recuperar mi contraseña | volver a entrar si me la olvidé | Alta |
| HU-24 | cliente | darme de baja | dejar de usar Cartio | Media |
| HU-25 | dueño | anular una visita mal cargada | corregir un error de la caja | Media |
| HU-26 | administrador | desactivar o reactivar un comercio y transferir su dueño | mantener la plataforma al día | Media |
| HU-27 | dueño | cargar el perfil, las imágenes y los horarios de mi comercio | que la ficha esté completa | Alta |
| HU-30 | usuario con sesión | ver dónde está abierta mi cuenta y cerrar esas sesiones | cortar un acceso que no reconozco | Media |
| HU-31 | usuario con sesión | cambiar mi contraseña desde el perfil | mantener mi cuenta segura sin pasar por el mail de recuperación | Media |
| HU-32 | visitante o cliente | ver en la portada los mejores comercios y platos | decidir rápido sin recorrer todo el catálogo | Media |

### Criterios de aceptación

**HU-01 — Registro y verificación**
- Dado un visitante, cuando se registra con nombre, email y la aceptación de los términos (sin contraseña), entonces se crea su cuenta y recibe un mail con un enlace para crear su contraseña, que vence a las 24 h (RN-22).
- Dado un email ya registrado, cuando intenta registrarse, entonces ve el mismo mensaje que un registro exitoso, en el mismo tiempo de respuesta: el mail se envía después de responder. La dueña de ese email recibe un aviso de que alguien intentó registrarse con él.
- Dada una persona con un enlace vigente de verificación, puede abrirlo desde otro dispositivo y elegir su contraseña de **10 caracteres o más**. Al confirmar se verifica la cuenta, se cierran las sesiones anteriores y la persona queda con la sesión iniciada (RN-22).
- Dado un login fallido, por contraseña incorrecta, email inexistente o usuario dado de baja, entonces el mensaje es siempre "Email o contraseña incorrectos".
- Dada una persona con la cuenta sin verificar, cuando pide reenviar el enlace con su email (con o sin sesión) o se registra de nuevo con él, entonces se reenvía, hasta 3 veces por hora, y la respuesta es la misma exista o no la cuenta.
- Dado un cliente sin verificar, cuando intenta sumar un sello, canjear, reseñar, denunciar o usar el asistente, entonces ve "Verificá tu email para continuar" (RN-22).

**HU-02 — Listado con filtros**
- Dado un visitante, cuando abre `/comercios`, entonces ve los comercios activos ordenados por **Puntaje ajustado** (RN-15), sin necesidad de iniciar sesión.
- Cuando toca "Cerca tuyo" y da permiso de ubicación, entonces el listado se ordena por distancia y cada tarjeta muestra los metros o kilómetros. La ubicación viaja en el cuerpo de la búsqueda, redondeada a unos 100 m, nunca en la URL; la respuesta no se cachea.
- Si no da permiso, el orden por cercanía no aparece y el listado sigue ordenado por Puntaje ajustado.
- Puede combinar los filtros de tipo, "abierto ahora" (RN-41), Puntuación mínima (que excluye a los "Nuevo", RN-14), rango de precio ($ a $$$$) y etiquetas de producto (sin TACC, vegano, vegetariano, picante, sin lactosa).
- Los filtros quedan en la URL, así se pueden compartir y sobreviven al botón Atrás.

**HU-03 — Mapa**
- Dado un visitante, cuando abre el mapa, entonces ve los comercios activos de la zona visible. Si dio permiso de ubicación, el mapa se centra en él; si no, en el centro configurado (Corrientes).
- Cuando mueve el mapa, entonces se cargan los comercios de la nueva zona, con los mismos filtros que el listado.
- Cuando toca un marcador, entonces ve el nombre, el tipo, la Puntuación y un enlace a la ficha.

**HU-04 — Ficha y menú**
- Dado un comercio activo, la ficha muestra:
  - nombre, tipo, imágenes, Puntuación o "Nuevo";
  - dirección, horarios y si está abierto ahora;
  - rango de precio, servicios y medios de pago;
  - el menú por categorías;
  - las reseñas publicadas, de la más nueva a la más vieja.
- Los productos agotados se muestran tachados; los archivados no se muestran.
- Dado un comercio desactivado o inexistente, la ficha responde "No encontramos este comercio" (RN-24).

**HU-05 — Abrir en Google Maps**
- Cuando toca "Cómo llegar", entonces se abre Google Maps con las coordenadas del comercio.

**HU-06 — Sumar sello mostrando mi QR**
- Dado un cliente verificado, cuando abre "Mi QR", entonces ve un QR que se renueva cada 30 s y cuyo token vence a los 60 s (RN-03).
- Dado un QR válido, cuando un empleado del comercio lo escanea, ve el nombre de pila del cliente y confirma, entonces se registra la visita y se suma un sello (RN-01).
- Dado un cliente que ya sumó una visita hoy en ese comercio, cuando se escanea otro QR suyo, entonces se responde 409: la caja ve "Este cliente ya sumó el sello de hoy" (RN-02).
- Dado un token ya usado o vencido, cuando se escanea, entonces se rechaza (RN-03).
- Dado un miembro de ese comercio, cuando se escanea su QR en su propio comercio, entonces se rechaza (RN-08).

**HU-07 — Sumar sello escaneando el QR del comercio**
- Dado un empleado en el Modo caja que tocó "Cobrar con sello", cuando el cliente escanea el QR dentro de los 60 s, entonces se suma el sello y la pantalla de la caja lo muestra como usado en 2 s o menos.
- Dado un cliente a más de 150 m del comercio, o con una precisión de ubicación peor que 100 m, cuando escanea el QR, entonces se rechaza (RN-04).
- Dado un cliente que no dio permiso de ubicación, cuando quiere escanear, entonces la app le ofrece mostrar su QR en la caja.

**HU-08 — Mis cartones**
- Dado un cliente con sellos, cuando abre "Mis sellos", entonces ve un cartón por comercio con:
  - el saldo de sellos válidos (RN-06);
  - el vencimiento más próximo;
  - cuántos le faltan para cada recompensa.
- Dado un comercio desactivado, su cartón se ve, pero sin poder canjear (RN-24).
- Dado un sello de una visita anulada, no cuenta en el saldo (RN-25).

**HU-09 — Canjear recompensa**
- Dado un cliente verificado con saldo suficiente, cuando pide el canje, entonces se crea un canje pendiente con un código de 6 dígitos válido por 15 min (RN-07).
- Dado un cliente con un canje pendiente en ese comercio, cuando pide otro, entonces se rechaza hasta que el primero se entregue, se cancele o venza.
- Dado un canje pendiente, cuando el cliente lo cancela, entonces pasa a cancelado y no se descuenta nada.
- Dado un canje que venció sin entregarse, entonces no se descuenta ningún sello.

**HU-10 — Dejar una reseña**
- Dado un cliente con una visita verificada, no anulada, de hace menos de 7 días y sin reseña, cuando completa el formulario, entonces se publica la reseña (RN-10, RN-11, RN-12).
- El formulario exige:
  - puntuación general;
  - al menos un producto con su puntuación;
  - un texto de 80 a 2000 caracteres.

  Los aspectos, el momento del día, la modalidad, "volvería", las etiquetas y hasta 3 fotos son opcionales (RN-17).
- Dado un cliente sin visita en ese comercio, entonces no ve el botón de reseña y la API rechaza el intento.
- Dentro de las 48 h puede editarla. En cualquier momento puede borrarla (RN-13).

**HU-11 — Preguntar al asistente**
- Dada la pregunta "¿Dónde se come el mejor asado?", cuando hay reseñas de asado, entonces responde con hasta 3 comercios del sistema ordenados por Puntaje ajustado. Cada uno lleva producto, precio, Puntuación, cantidad de reseñas y un enlace a su ficha.
- Dado que no hay datos para responder, entonces lo dice y no inventa comercios (RN-30).
- Dado un cliente que ya obtuvo 20 respuestas en el día, que ya tiene una consulta en curso o que hizo 3 en el último minuto, entonces se rechaza con un 429 (RN-31, RNF-08).
- Dado que el proveedor de IA está saturado, o que el servidor llegó a su tope diario de tokens, entonces ve que el asistente llegó a su límite y la consulta no se descuenta. Un cliente que gasta 25.000 tokens en el día recibe un 429 (RN-31).
- Dada una pregunta muy abierta ("algo para comer"), cuando el asistente necesita aclarar, entonces repregunta con 2 a 4 opciones cerradas que se tocan como chips; la repregunta no descuenta de las 20 consultas, y después de 2 repreguntas seguidas tiene que recomendar o abstenerse (RN-31).
- Dada una respuesta, cuando toco "Más barato", "Abierto ahora" o "Cerca mío" (si activé la ubicación), entonces el asistente repite la búsqueda con ese cambio y cuenta como una consulta con respuesta (RN-31, #279).
- Dado el asistente, cuando tengo una zona aproximada o GPS activo desde la barra superior (`~100 m`, solo en memoria, sin enviarse al modelo ni guardarse), entonces viaja por defecto con la pregunta, el compositor muestra la zona activa con opciones para cambiarla o quitarla, y las tarjetas muestran la distancia; si pregunto por cercanía sin zona activa, responde que la necesita (o repregunta por lugar) y ofrece `"Elegir zona"` para abrir el selector del navbar (#279, #423, RNF-09).
- Dado un cliente con 5 consultas con respuesta o menos por usar hoy, entonces ve "Te quedan N consultas hoy"; con 40 pedidos en el día, contando las repreguntas, se rechaza con un 429 (RN-31).
- El asistente avisa que las preguntas las procesa un proveedor externo de IA.

**HU-12 — Confirmar la visita escaneando el QR del cliente**
- Dado un miembro en el Modo caja de su comercio, cuando escanea un QR del cliente válido, entonces ve el nombre de pila del cliente y un botón "Confirmar".
- Cuando confirma, entonces la caja muestra "Sello sumado" y el cliente ve su nuevo saldo al actualizar.
- Los rechazos de HU-06 se muestran con mensajes para la caja.

**HU-13 — Mostrar el QR del comercio**
- Dado un miembro en el Modo caja, cuando toca "Cobrar con sello", entonces la pantalla muestra un QR de un solo uso que se renueva cada 30 s, con una cuenta regresiva.
- Cuando un cliente lo escanea, entonces la pantalla muestra "Sello sumado" con el nombre de pila del cliente, en 2 s o menos.

**HU-14 — Entregar un canje**
- Dado un miembro en el Modo caja, cuando ingresa el código de 6 dígitos de un canje pendiente de su comercio, entonces ve la recompensa y el nombre de pila del cliente, y puede marcarla como entregada.
- Al entregarla, se descuentan los sellos que vencen antes (RN-09). Si otro miembro ya la entregó, o el cliente la canceló, responde 409.
- Si el saldo ya no alcanza, se responde 409 y el canje vence (RN-07).
- Un código vencido, cancelado o de otro comercio se rechaza con "Código inválido o vencido".

**HU-15 — Gestionar el menú**
- El dueño crea, edita y ordena categorías y productos, con nombre, descripción, precio, foto y etiquetas.
- Puede marcar un producto como agotado y volver a ponerlo disponible.
- Puede archivarlo: deja de verse en el menú, pero sus reseñas siguen asociadas.
- Un producto con reseñas o recompensas no se borra, se archiva.

**HU-16 — Recompensas y vencimiento**
- El dueño crea una recompensa eligiendo un producto de su menú y su costo, entre 1 y 50 sellos. Puede editarla y desactivarla (RN-26).
- El dueño configura el vencimiento de los sellos entre 30 y 365 días; el cambio vale para los sellos nuevos (RN-06).

**HU-17 — Empleados**
- El dueño agrega un empleado escribiendo su email. Si no existe una cuenta verificada con ese email, o es de un administrador, ve "No hay una cuenta verificada con ese email". Puede hacer hasta 20 búsquedas por hora (RN-21).
- El dueño ve la lista de empleados y puede quitar a cualquiera; el empleado quitado pierde el acceso en su siguiente pedido (RN-21).

**HU-18 — Responder reseñas**
- El dueño responde una vez una reseña publicada de su comercio, con hasta 1000 caracteres. La respuesta se ve debajo de la reseña.
- Puede editar o borrar su respuesta (RN-18).

**HU-19 — Métricas**
- El dueño ve, para los últimos 30 días:
  - visitas por día, sin contar las anuladas;
  - canjes entregados;
  - el promedio de la puntuación general de las reseñas publicadas en esos 30 días, calculado al consultar, junto a la Puntuación acumulada del comercio.

**HU-20 — Alta de un comercio**
- El admin carga nombre, tipo, dirección, ubicación en el mapa, rango de precio, al menos un horario y el email del dueño (RN-20).
- Al guardar, el comercio queda publicado y con su programa de sellos.
- Si el email del dueño no tiene cuenta, se crea y el dueño recibe un mail para definir su contraseña.
- Si el email es de un administrador, se rechaza (RN-27).
- El enlace para definir la contraseña vence a las 24 h y, al usarlo, el email queda verificado.

**HU-21 — Moderación**
- El admin ve las denuncias abiertas con la reseña y el motivo.
- Al aceptar una denuncia, la reseña y sus fotos se ocultan y la Puntuación se recalcula. Al rechazarla, no cambia nada (RN-16).
- El admin puede ocultar o restaurar cualquier reseña.

**HU-22 — Favoritos**
- Un cliente con sesión marca o desmarca un comercio como favorito desde la ficha o el listado.
- Ve sus favoritos en una lista propia.

**HU-23 — Recuperar la contraseña**
- Dado un email, cuando se pide recuperar la contraseña, entonces siempre se ve el mismo mensaje, en el mismo tiempo de respuesta. Si la cuenta existe, se manda un enlace que vence a 1 h.
- Al definir la contraseña nueva, se cierran todas las sesiones del usuario y, si su email estaba sin verificar, queda verificado (RN-22).

**HU-24 — Baja**
- El cliente pide la baja desde su perfil y la confirma con su contraseña. Elige si sus reseñas quedan firmadas como "Usuario dado de baja" o se borran. Se aplican los efectos de RN-23 y se cierra su sesión.
- Un dueño ve "Pedile al administrador que transfiera tu comercio antes de darte de baja".

**HU-25 — Anular una visita**
- El dueño ve las visitas de las últimas 24 h y puede anular una con un motivo (RN-25).
- No puede anular una visita cuyo sello ya se usó en un canje entregado.
- Si la visita tenía una reseña, la reseña no se oculta: queda denunciada automáticamente para que la revise el admin.

**HU-26 — Desactivar un comercio y transferir el dueño**
- El admin desactiva o reactiva un comercio y se aplican los efectos de RN-24.
- El admin transfiere el comercio a otro usuario que no sea administrador: el dueño anterior deja de serlo.

**HU-27 — Perfil del comercio**
- El dueño edita:
  - la descripción, el logo y la portada;
  - la dirección y la ubicación;
  - los teléfonos y las redes;
  - el rango de precio, los servicios y los medios de pago;
  - los horarios, con franjas que pasan la medianoche y la opción de abrir las 24 h (RN-41).
- Las imágenes son JPG, PNG o WebP de 2 MB como máximo, reducidas en el celular.

**HU-28 — Memoria de preferencias del asistente (opcional)**
- Como cliente, puedo activar desde mi perfil que el asistente recuerde mis preferencias (dieta y restricciones, zona y presupuesto, tipos de comercio que me gustan y que no) para no repetirlas en cada pregunta. Está apagada por defecto.
- Antes de activarla leo qué se guarda, que las restricciones de salud son datos sensibles (Ley 25.326) y cómo borrarlo.
- Con la memoria activada, el asistente detecta mis preferencias en lo que le escribo, las usa como filtros y me avisa qué tuvo en cuenta ("Tuve en cuenta que sos vegano"). Lo que pido en la pregunta siempre pesa más que lo que recuerda.
- Con la memoria activada también puede recordar frases cortas sobre mis gustos ("evito los lugares ruidosos"), que veo con mis palabras en "Otras cosas que recuerdo" y me avisa cuándo las usó ("Tuve en cuenta lo que me contaste"). No guarda datos de otras personas ni de salud como frases.
- Veo todo lo que recuerda, borro una preferencia, una frase o todo, y puedo apagar la memoria: apagarla borra lo guardado. Al darme de baja se borra todo (RN-43).

**HU-29 — Datos personales en los textos libres**
- Como cliente, si escribo un teléfono, un mail o un DNI en una reseña o en una pregunta al asistente, no se publica ni se manda a un servicio externo: se reemplaza por una etiqueta (RN-42).
- Como autor, veo mi reseña tal como la escribí; el resto ve la versión anonimizada.
- Como dueño, veo las reseñas y mis respuestas ya anonimizadas.
- Como administrador, veo el original al revisar una denuncia (RN-16).
- La anonimización es de mejor esfuerzo: no garantiza anonimato total, y la web no lo promete.

**HU-30 — Mis sesiones**
- Como usuario con sesión (cualquier rol, con el email verificado o no), desde mi perfil veo las sesiones activas de mi cuenta: navegador y sistema, cuándo se abrió, última actividad y cuándo vence. La de este dispositivo va primera y marcada.
- Puedo cerrar una, o todas menos la actual, con confirmación. La sesión cerrada deja de funcionar en el pedido siguiente.
- Veo, solo para consultar, las 10 sesiones cerradas o vencidas que se usaron más recientemente.
- En las tres cuentas del acceso rápido de demo (cliente, dueño y empleado), que comparten varias personas, veo y cierro solo mi sesión. Las demás cuentas del seed se tratan como cualquiera.
- No se muestra ni se guarda la dirección IP o la ubicación de cada sesión.

**HU-31 — Cambiar mi contraseña**
- Como usuario con sesión (cualquier rol, con el email verificado o no), desde `/perfil/seguridad` confirmo mi contraseña actual, elijo una nueva de 10 caracteres o más, distinta de la actual, y la repito.
- Puedo cerrar las sesiones de los otros dispositivos (marcado por defecto). La de este dispositivo sigue abierta.
- Recibo un mail "Cambiaste tu contraseña de Cartio" con la fecha, el dispositivo y si se cerraron las otras sesiones.
- Con 5 intentos en 15 minutos, la API pide esperar. Las cuentas de demo no pueden cambiarla (`RN-46`).

**HU-32 — Destacados de la portada**
- Como visitante o cliente, la portada me ofrece hasta 10 comercios y 10 platos, los mejor puntuados (`RN-47`).
- Primero van los que tienen 3 reseñas o más; los "Nuevo" solo completan si faltan.
- Un mismo comercio no ocupa más de 2 de los 10 platos.

## 7. Requisitos no funcionales

| ID | Categoría | Requisito |
|---|---|---|
| RNF-01 | Seguridad | Contraseñas con argon2id; access token de 15 min; refresh token rotativo en cookie `HttpOnly` |
| RNF-02 | Seguridad | Toda ruta declara su política de permisos; lo no permitido se niega |
| RNF-03 | Rendimiento | Con la API despierta, el LCP de las pantallas principales es menor a 2,5 s en Lighthouse móvil con red "Slow 4G" y un celular de gama media emulado, con la limitación aplicada de verdad (`--throttling-method=devtools`, #448) |
| RNF-04 | Rendimiento | El asistente muestra el primer fragmento de la respuesta en menos de 3 s en 9 de cada 10 preguntas de una lista fija de 20 |
| RNF-05 | Accesibilidad | WCAG 2.2 AA; además, áreas táctiles de 44 px o más como regla propia |
| RNF-06 | Compatibilidad | Funciona como PWA instalable en Chrome para Android y Safari para iOS de los últimos 2 años |
| RNF-07 | Costo | Todo el despliegue funciona en planes gratuitos |
| RNF-08 | Abuso | Límites por cuenta y por IP, más un límite global de mails (detalle en `docs/sad.md` › Abuso y red). Los límites son: login, 5 fallidos cada 15 min por cuenta y por IP; acceso rápido de demo, 20 cada 15 min por IP (si está activo, #290); registro, 5 por hora por IP; solicitud para sumar comercio, 3 por hora por IP (#291); recuperación de contraseña y reenvío de verificación, 3 por hora por email y 10 por hora por IP; cambio de contraseña con sesión, 5 cada 15 min por usuario (RN-46); escaneo del QR del comercio, 10 por minuto; pedido de canje, 5 por hora; denuncias, 10 por día; subida de fotos, 20 por día; búsqueda de empleados, 20 por hora por dueño; asistente, 3 por minuto, una consulta por vez por cliente y 40 pedidos por día (RN-31); mails, 150 por día en total (al llegar, solo salen los de seguridad de la cuenta: verificación, recuperación y aviso de contraseña cambiada, hasta un tope duro de 190 por día); cuerpo JSON, 100 kB como máximo |
| RNF-09 | Privacidad | Términos y política de privacidad aceptados al registrarse. La política informa, según la Ley 25.326: qué datos se tratan y para qué; los destinatarios y la transferencia internacional (Supabase, Render, Vercel, Groq, Mailjet); cómo pedir acceso, rectificación y supresión; y que la AAIP es la autoridad de control. La ubicación del cliente no se guarda ni viaja en las URL; las consultas al asistente se borran a los 30 días; la baja anonimiza la cuenta y deja elegir si se borran las reseñas (RN-23) |
| RNF-10 | Disponibilidad | Si la API tarda en despertar, la web muestra "Estamos despertando el servidor…" a los 3 s y reintenta hasta 90 s para cubrir un arranque en frío de más de un minuto; nada del dominio funciona sin conexión |

## 8. Métricas de éxito (demo)

Con 15 comercios, 20 clientes y unas 200 reseñas de prueba, en menos de 5 minutos, siguiendo [demo-script.md](demo-script.md):
- un cliente encuentra un comercio con filtros;
- suma un sello con cada QR, en dos comercios distintos por RN-02;
- canjea una recompensa;
- deja una reseña;
- recibe una respuesta útil del asistente.

## 9. Supuestos, riesgos y preguntas abiertas

- Los datos son ficticios; no hay comercios reales.
- **Plazo:** unas 3 semanas de desarrollo desde el 30/11.
- **Render:** el plan gratuito apaga la API tras 15 min sin uso y tarda cerca de un minuto en volver. Se la despierta con `/api/health/ready` antes de la demo, nunca con el seed.
- **Supabase:** pausa un proyecto gratuito tras una semana sin actividad. Hay que revisarlo antes de la demo.
- **Mail:** Render gratuito bloquea el SMTP. Los mails salen por la API de Mailjet y pueden caer en spam; la interfaz lo avisa.
- **Groq:** el plan gratuito permite unos 8.000 tokens por minuto para toda la app. En la demo, el asistente se usa de a una persona.
- **Pendiente:** confirmar con la cátedra si pide entregables extra (informe, diagramas, video).
