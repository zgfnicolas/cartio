# Roles y permisos

## Roles

| Rol | Quién es | Cómo obtiene el rol |
|---|---|---|
| Visitante | Persona que usa Cartio sin iniciar sesión | No tiene cuenta, o no inició sesión |
| Cliente | Persona que come en los comercios | Autoregistro; casi todo exige el email verificado (RN-22) |
| Empleado | Personal de caja de un comercio | Lo agrega el dueño de ese comercio (RN-21) |
| Dueño | Responsable de un comercio | Lo da de alta un administrador junto con el comercio (RN-20) |
| Administrador | Equipo de Cartio | Se crea por seed; no hay alta desde la app |

- **Roles globales:** cliente y administrador (`customer` y `admin` en el código). Viajan en el token y son **excluyentes** (RN-27).
- **Roles por comercio:** dueño y empleado (`owner` y `staff`, tabla `merchant_members`). Se consultan en cada pedido, para que quitar a un empleado tenga efecto inmediato.
- **Combinación:** un cliente puede ser, además, dueño o empleado de uno o varios comercios.
- **Dueño:** cada comercio tiene uno solo (RN-20).

## Matriz de permisos

✓ = permitido. Lo que no figura, se niega. Las acciones de empleado y dueño valen **solo para su comercio**. Las que dicen "verificado" exigen el email verificado (RN-22).

| Acción | Visitante | Cliente | Empleado | Dueño | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| Ver comercios activos, menús, reseñas publicadas, el mapa y los destacados de la portada (RN-47) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Enviar solicitud para sumar un comercio (`/sumar-comercio`, #291) | ✓ | ✓ | ✓ | ✓ | ✓ |
| Registrarse e iniciar sesión | ✓ | | | | |
| Renovar o cerrar la sesión del dispositivo | | ✓ | ✓ | ✓ | ✓ |
| Ver sus sesiones y cerrarlas (HU-30; no exige el email verificado) | | ✓ | ✓ | ✓ | ✓ |
| Cambiar mi contraseña con la actual (RN-46, HU-31; no exige el email verificado; no en las cuentas de demo) | | ✓ | ✓ | ✓ | ✓ |
| Verificar el email con el enlace de registro, elegir su contraseña y quedar con la sesión iniciada (RN-22) | ✓ | ✓ | ✓ | ✓ | |
| Pedir el enlace de recuperación y elegir una contraseña con el enlace propio (RN-22) | ✓ | | | | |
| Definir la contraseña y verificar el email con el enlace de bienvenida del dueño (RN-20) | ✓ | | | | |
| Pedir el reenvío del enlace de verificación con el email, sin sesión (RN-22) | ✓ | ✓ | ✓ | ✓ | |
| Ver y editar su perfil (salvo el email) | | ✓ | ✓ | ✓ | ✓ |
| Darse de baja (RN-23; el dueño, solo después de que transfieran su comercio) | | ✓ | ✓ | ✓* | |
| Ver, marcar y quitar favoritos | | ✓ | | | |
| Mostrar su QR para sumar un sello (verificado) | | ✓ | | | |
| Escanear el QR del comercio (verificado, RN-04) | | ✓ | | | |
| Ver sus cartones, su historial de visitas y sus canjes | | ✓ | | | |
| Pedir y cancelar un canje (verificado) | | ✓ | | | |
| Reseñar una visita propia y pedir la URL firmada para sus fotos (verificado) | | ✓ | | | |
| Editar su reseña (48 h) y borrarla | | ✓ | | | |
| Denunciar una reseña (verificado) | | ✓ | ✓ | ✓ | |
| Consultar al asistente de IA (verificado); puede usar sus propios favoritos, sellos y recompensas, nunca los de otra persona (RN-30) | | ✓ | | | |
| Activar la memoria del asistente, ver y borrar sus preferencias (RN-43; no exige el email verificado, borrar es un derecho) | | ✓ | | | |
| Usar el **Modo caja** | | | ✓ | ✓ | |
| Ver el nombre de pila y confirmar una visita con el QR del cliente (verificado) | | | ✓ | ✓ | |
| Emitir y consultar el estado del propio QR del comercio (verificado) | | | ✓ | ✓ | |
| Ver los canjes pendientes y entregarlos con el código (verificado) | | | ✓ | ✓ | |
| Anular una visita (verificado, 24 h, RN-25) | | | | ✓ | |
| Ver el historial de visitas y canjes del comercio | | | | ✓ | |
| Editar perfil, horarios, ubicación y rango de precio del comercio, y pedir URLs firmadas para sus imágenes | | | | ✓ | |
| Gestionar menú: productos, categorías, agotado y archivado | | | | ✓ | |
| Gestionar recompensas y el vencimiento de los sellos (verificado, RN-06, RN-22, RN-26) | | | | ✓ | |
| Agregar, listar y quitar empleados (verificado, RN-21) | | | | ✓ | |
| Responder reseñas y editar o borrar las respuestas de su comercio (verificado, RN-18, RN-22) | | | | ✓ | |
| Consultar el listado privado de reseñas y sus totales para su comercio activo (verificado, HU-18, RN-22, RN-24) | | | | ✓ | |
| Ver métricas del comercio, editar metas OKR y exportar informes anónimos (verificado) | | | | ✓ | |
| Dar de alta comercios y dueños (RN-20) | | | | | ✓ |
| Editar cualquier comercio y transferir el dueño | | | | | ✓ |
| Ver todos los comercios, incluidos los desactivados, y desactivarlos o reactivarlos (RN-24) | | | | | ✓ |
| Ver las denuncias, resolverlas y ocultar o restaurar reseñas (RN-16) | | | | | ✓ |
| Ver el texto original de una reseña (RN-42): el autor, la suya; el admin, al moderar. Los demás roles, el público y el asistente ven solo la versión anonimizada | | ✓ | | | ✓ |

**Notas:**
- **"Cliente" en la matriz:** dueños y empleados también son clientes y pueden hacer todo lo de esa columna, **menos sumar sellos, pedir canjes o reseñar en el comercio donde son miembros** (RN-08); los favoritos sí se permiten.
- *** Baja del dueño:** mientras sea dueño de un comercio, la baja se rechaza; primero el admin lo transfiere (RN-23).
- **Historial del comercio:** el dueño ve de cada visita el nombre de pila y la inicial del apellido del cliente y del empleado, nunca el apellido completo ni el email.
- **Administrador:** no denuncia, no opera como cliente y no puede ser dueño ni empleado (RN-27).
- **Métricas del comercio:** visitas por día sin anuladas, canjes entregados y promedio de reseñas de los últimos 30 días junto a la Puntuación acumulada del comercio (RN-14), más el tablero ampliado con filtros, OKRs editables, cohortes, diagnóstico de menú/reseñas y exportación de informes (CSV, Excel `.xlsx`, JSON y vista imprimible PDF). Los clientes del ranking y las exportaciones se identifican únicamente por alias anónimos (`Cliente #1`, `Cliente #2`, …), sin exponer nombres, emails ni IDs personales.

## Reglas especiales

- La renovación y el cierre usan la cookie de refresh del dispositivo y validan el origen. Cerrar sesión sin una cookie devuelve `204` y limpia las cookies de sesión del navegador (la de refresh y la indicadora). Una cookie de refresh inválida en la renovación o el cierre devuelve `401` y también las limpia.
- Las sesiones se filtran por el usuario y la familia del access token: cerrar la de otra persona responde `404`. En las tres cuentas del acceso rápido de demo (con `DEMO_MODE`; las demás del seed no) se ve y se cierra solo la propia, y "cerrar las demás" responde `403` `shared_account`.
- En la verificación desde el enlace de registro, el token del correo identifica y autoriza la cuenta. La operación se puede completar desde otro dispositivo, sin iniciar sesión.
- El reenvío de verificación es público (RN-22, #434): recibe `{email}`, gasta el cupo antes de consultar la cuenta y responde siempre el mismo `202`, exista o no la cuenta. Solo manda mail a un cliente activo sin verificar.
- Un cliente solo ve y opera sus propios sellos, canjes, visitas, favoritos y reseñas: se filtra por el usuario del token, nunca por un id enviado por el cliente.
- En el **Modo caja**, el comercio sale de la ruta y se valida contra la membresía del usuario en cada pedido, nunca contra el cuerpo del pedido. Cada miembro entra con su propia sesión, y sus acciones quedan a su nombre.
- Un miembro del comercio no suma sellos, no canjea ni reseña en su propio comercio (RN-08).
- Un comercio desactivado no deja operar a sus miembros (RN-24).
- La lista de membresías del Modo caja está disponible para clientes verificados y muestra únicamente sus propios comercios. Si un comercio está desactivado, el selector lo indica y bloquea el acceso a su caja.
- Códigos de respuesta de los permisos:
  - **401:** sin sesión, o con una sesión vencida o de un usuario dado de baja.
  - **403:** rol equivocado en una ruta global, email sin verificar (RN-22) o un miembro que opera como cliente en su propio comercio (RN-08).
  - **404:** un recurso de otro usuario o de otro comercio, para no revelar que existe.
  - El resto de los códigos está en `docs/sad.md` › Errores.
