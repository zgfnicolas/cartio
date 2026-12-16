# #89 · Panel: menú, recompensas y vencimiento

Spec 11 (#24). Depende de #85 y reutiliza el panel de #88, las rutas de menú de #46 y las reglas de recompensas de #55.

## Fase 1 · Acceso y navegación

- Agregar Menú y Programa de sellos al panel del comercio seleccionado.
- Reutilizar el selector de comercios y el control de dueño con email verificado y comercio activo.

## Fase 2 · Menú (HU-15)

- Crear, renombrar y ordenar categorías. Crear, editar y ordenar sus productos.
- Usar la subida firmada para fotos. Mantener el estado agotado separado del archivado y confirmar el archivado antes de enviarlo.
- Guardar la disponibilidad junto con los datos del producto. Reintentar la foto sobre el producto guardado si la subida falla.
- En celular, llevar el foco al formulario y mantener la acción de guardado visible. Resaltar el producto y su categoría después del alta.

## Fase 3 · Recompensas (HU-16, RN-26)

- Listar recompensas activas y desactivadas mediante una consulta privada.
- Crear recompensas sobre un producto del comercio y editar el costo de 1 a 50 sellos y el estado. Conservar el producto de una recompensa existente y los canjes pendientes.
- Revalidar la propiedad del comercio y coordinar la reactivación con el archivado. Mostrar una vista previa del cartón.

## Fase 4 · Vencimiento y verificación (RN-06)

- Consultar y guardar el plazo de 30 a 365 días con los contratos existentes. Explicar que aplica a los sellos nuevos.
- Cubrir los flujos del dueño, los límites, el aislamiento y el rechazo de reactivar recompensas de productos archivados.
