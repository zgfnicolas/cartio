# Roles y permisos

## Roles

| Rol | Quién es | Cómo obtiene el rol |
|---|---|---|
| Cliente | Persona que come en los comercios | Autoregistro con email verificado |
| Empleado | Personal de caja de un comercio | Lo invita el dueño de ese comercio |
| Dueño | Responsable de un comercio | Lo da de alta un administrador junto con el comercio |
| Administrador | Equipo de Cartio | Se crea por seed; no hay alta desde la app |

Cliente y administrador son roles globales (`customer` y `admin` en el código) y viajan en el token. Dueño y empleado son roles **por comercio** (`owner` y `staff`, tabla `merchant_members`) y se consultan en cada pedido, para que quitar a un empleado tenga efecto inmediato. Una misma persona puede ser cliente y, a la vez, dueño o empleado de un comercio.

## Matriz de permisos

| Acción | Cliente | Empleado | Dueño | Admin |
|---|:-:|:-:|:-:|:-:|
| Ver comercios, menús y reseñas | ✓ | ✓ | ✓ | ✓ |
| Ver y editar su perfil | ✓ | ✓ | ✓ | ✓ |
| Mostrar su QR para sumar un sello | ✓ | | | |
| Escanear el QR del local | ✓ | | | |
| Ver sus cartones de sellos y su historial | ✓ | | | |
| Pedir un canje | ✓ | | | |
| Reseñar una visita propia | ✓ | | | |
| Editar su reseña | ✓ | | | |
| Denunciar una reseña | ✓ | ✓ | ✓ | |
| Consultar al asistente de IA | ✓ | | | |
| Confirmar una visita escaneando el QR del cliente | | ✓ | ✓ | |
| Generar el QR del local | | ✓ | ✓ | |
| Ver y entregar canjes pendientes | | ✓ | ✓ | |
| Editar perfil, horarios y ubicación del comercio | | | ✓ | |
| Gestionar menú y recompensas | | | ✓ | |
| Invitar y quitar empleados | | | ✓ | |
| Responder reseñas | | | ✓ | |
| Ver métricas del comercio | | | ✓ | |
| Dar de alta comercios y dueños | | | | ✓ |
| Moderar denuncias | | | | ✓ |

Las acciones de empleado y dueño valen **solo para su comercio**.

## Reglas especiales

- Un cliente solo ve y opera sus propios sellos, canjes, visitas y reseñas: se filtra por el usuario del token, nunca por un id enviado por el cliente.
- En el modo caja, el comercio sale de la ruta y se valida contra la membresía del empleado; nunca del cuerpo del pedido.
- Un empleado no puede confirmar su propia visita como cliente en el comercio donde trabaja.
- Un cliente solo puede editar su reseña durante las 48 h siguientes a publicarla (RN-13).
- Un recurso de otro usuario o de otro comercio responde 404, no 403, para no revelar que existe.
