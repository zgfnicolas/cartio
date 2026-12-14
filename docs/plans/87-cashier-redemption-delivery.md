# Plan del #87 · Entrega de canjes en Modo caja

Base: `develop` (`b05d259`). Rama: `feat/87-modo-caja-entrega-de-canjes`.

## 1. Acceso e ingreso

Agregar el acceso desde el comercio elegido en caja y un campo accesible de seis dígitos con teclado numérico, pegado y ceros iniciales.

## 2. Vista previa y pendientes

Usar los contratos y rutas existentes del #58 para consultar los pendientes y buscar un canje por código. Mostrar recompensa, nombre de pila, costo y vencimiento. La lista de pendientes es de consulta y no contiene códigos ni acciones de entrega.

## 3. Entrega y errores

Confirmar explícitamente la entrega mediante la API. Conservar la clave de idempotencia para reintentos de resultado incierto y exigir un nuevo clic al volver la conexión. Mostrar los errores de código inválido o vencido, conflictos y pérdida de acceso, y refrescar la lista tras una entrega confirmada.

## 4. Verificación y documentación

Cubrir ingreso, vista previa, entrega, pendientes, vencimiento, conflictos, permisos y reintentos. Revisar accesibilidad y registrar el resultado en el changelog y la guía de pantallas.
