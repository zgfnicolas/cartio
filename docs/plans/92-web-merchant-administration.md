# Plan del #92 · Administración de comercios en la web

Rama `feat/92-administracion-de-comercios-web` desde `develop`. El [ticket #92](https://github.com/zgfnicolas/cartio/issues/92) cubre HU-20 y HU-26. Sus dependencias #70 y #71 están cerradas. Los endpoints administrativos del #42 y #48 ya están disponibles.

## Fase 1 · Acceso y listado administrativo

- Montar el panel con `SideNav`, habilitar «Comercios» y «Nuevo comercio» y proteger las rutas con la sesión y el rol administrador. La API sigue validando el rol. Moderación corresponde al #93.
- Implementar `/admin/comercios` sobre `GET /api/v1/admin/merchants`. Mostrar nombre, tipo, dueño, email y estado, con filtros Todos, Activos y Desactivados, búsqueda y paginación por cursor. Reiniciar la paginación al cambiar la búsqueda o el estado.
- Conservar la búsqueda por nombre y slug y sumar dirección al filtro parametrizado del servidor. Para los contadores del tablero, devolver totales por estado para la búsqueda sin el filtro de estado ni el cursor. No deducir totales a partir de la página cargada.

## Fase 2 · Alta y edición

- Usar `/admin/comercios/nuevo` para crear y `/admin/comercios/[merchantId]/editar` para editar. Reutilizar los componentes del sistema de diseño, React Hook Form y los contratos Zod para validar tipo, dirección, coordenadas, rango de precios, horarios y email del dueño según la operación.
- Pedir latitud y longitud con campos explícitos, tal como pide el ticket. Reutilizar la validación de coordenadas y las reglas de franjas horarias, incluidas las nocturnas y de 24 h. La edición se inicializa con el detalle de la API y envía solo los campos modificados.
- Consumir el alta, detalle y edición del API administrativo. Mostrar el resultado del alta y el vencimiento inicial de 180 días. Explicar cuándo corresponde el enlace de bienvenida en el formulario y confirmar únicamente lo que devuelve la API. El dueño se cambia mediante la transferencia.

## Fase 3 · Transferencia y cambios de estado

- Usar diálogos de confirmación que identifiquen el comercio y la acción. En transferencia, mostrar el dueño actual, pedir el email del nuevo y presentar los errores del servidor de cuenta no disponible, administrador o dueño actual.
- Consumir los endpoints existentes de transferencia, desactivación y reactivación. Explicar los efectos de desactivar y que reactivar no repone canjes cancelados. Mostrar los efectos confirmados sin inventar un número de canjes pendientes.
- Evitar envíos repetidos, mantener el formulario abierto cuando falla la operación y actualizar listado, contadores y detalle al confirmar el servidor.

## Fase 4 · Pruebas y documentación

- Probar en web el acceso por rol, listado y filtros, reinicio de cursor, alta con coordenadas y horarios, edición parcial, transferencia y cambios de estado. Cubrir errores y accesibilidad de formularios y diálogos.
- Cubrir en PostgreSQL la búsqueda por dirección, los totales por estado y los permisos de los endpoints administrativos afectados. Verificar contratos de respuesta y actualizar OpenAPI cuando cambie el listado.
- Actualizar `docs/screens.md`, `docs/sad.md` y el changelog. Ejecutar compilación, TypeScript, lint y las suites afectadas. Los datos necesarios para el alcance del ticket ya existen en el esquema.
