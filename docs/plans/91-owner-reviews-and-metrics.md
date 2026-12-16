# Plan del #91 · Panel: reseñas, respuestas y métricas

Rama `feat/91-panel-resenas-respuestas-y-metricas` desde `develop`. El [ticket #91](https://github.com/zgfnicolas/cartio/issues/91) cubre HU-18 y HU-19. Su dependencia #85 está cerrada. El panel del #90 y las correcciones del #89 ya están integrados.

## Fase 1 · Listado de reseñas del dueño

- Agregar una lectura privada con el identificador del comercio en la URL. Usar `GET /merchants/:merchantId/reviews/management` para distinguirla del listado público `GET /merchants/:slug/reviews`.
- Exigir sesión, email verificado y membresía de dueño de un comercio activo. Responder con `Cache-Control: no-store` y reutilizar la proyección de reseñas públicas para conservar el tratamiento de autores, fotos y respuestas.
- Aplicar el filtro «Sin responder» antes de paginar en el servidor. Mantener el orden por fecha e ID y devolver los totales de «Todas» y «Sin responder» para los contadores del panel. Validar consultas y documentar el contrato en OpenAPI.

## Fase 2 · Responder y denunciar desde el panel

- Habilitar `/panel/[merchantId]/resenas` en la navegación existente. Mostrar «Sin responder» por defecto, permitir alternar a «Todas» y cubrir carga, lista vacía, error y paginación.
- Reutilizar las rutas de creación, edición y borrado de respuestas del #64 y la hoja de denuncia del #65. Aplicar el límite de 1000 caracteres del esquema compartido, confirmar el borrado y conservar el borrador si falla el envío.
- Actualizar el listado y sus contadores tras cada cambio de respuesta. Si una reseña se responde por primera vez, sale de «Sin responder». Si se borra la respuesta, vuelve a ese filtro. La denuncia se envía al flujo de moderación existente.

## Fase 3 · Métricas de los últimos 30 días

- Agregar la sección de métricas encima del historial existente en `/panel/[merchantId]/metricas`. Consumir el endpoint privado `GET /merchants/:merchantId/metrics` del #68 y mantener los controles de anulación de visitas del #90.
- Mostrar visitas sin anuladas, canjes entregados y promedio de las reseñas publicadas del período. Acompañar el promedio con la Puntuación acumulada y respetar la etiqueta «Nuevo» de RN-14. Usar el rango de días calendario devuelto por la API en hora de Argentina.
- Presentar el detalle diario en una tabla accesible. El Spec 11 excluye los gráficos de métricas. Actualizar las métricas cuando se confirma una anulación y conservar estados independientes de carga, error y ausencia de datos para las dos secciones.

## Fase 4 · Pruebas y documentación

- Probar la lectura privada con PostgreSQL para dueño, empleado, comercio ajeno o inactivo, consulta inválida, contadores y paginación con filtro.
- Probar en la web la publicación, edición, borrado y denuncia, los errores sin pérdida del borrador y la accesibilidad con axe. Cubrir métricas con cero actividad, sin reseñas, Puntuación «Nuevo» y actualización tras anular una visita.
- Actualizar la documentación de pantallas y el changelog. Correr compilación, TypeScript, lint y pruebas de los componentes y endpoints afectados. Los datos necesarios ya existen en el esquema.
