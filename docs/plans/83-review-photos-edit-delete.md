# Plan: reseñas con fotos, edición y borrado

Fecha: 2026-12-12 · Issue: #83 (spec #23, ticket 10.5) · Rama: `feat/83-resena-con-fotos-edicion-borrado` · Estado: Implementación y verificaciones listas sobre `develop` `c01ad84`; pendiente commit y push manuales

## Contexto y alcance

El ticket implementa en la web el recorrido de reseñas verificadas: crear una reseña desde una visita, adjuntar hasta tres fotos, consultar las reseñas propias, editarlas durante 48 horas y borrarlas cuando la persona quiera. La dependencia declarada, #77 (reseñas públicas y puntuación), está cerrada e integrada en `develop`.

Incluye:

- formulario guiado de tres pasos: puntuación general y productos; aspectos opcionales; texto, etiquetas, recomendación y fotos;
- contador de 80 a 2000 caracteres alineado con la validación por puntos Unicode de `packages/shared`;
- reducción de fotos en el cliente a un máximo de 1280 px de lado mayor y 2 MB, y hasta tres archivos JPG, PNG o WebP;
- conservación del formulario y de las fotos pendientes si falla una subida, con reintento explícito sin volver a crear la reseña;
- pantalla “Mis reseñas”, acceso desde el perfil, edición durante 48 horas, borrado lógico disponible siempre y confirmación destructiva;
- indicador “Oculta por moderación”; una reseña oculta no se puede editar y sus fotos no se muestran;
- integración con la ruta de resultado de una visita confirmada para iniciar una reseña, sin construir el historial completo de visitas;
- tests de hooks y pantallas con MSW, Testing Library y axe.

Quedan fuera: denuncias de reseñas (#84), respuestas del dueño, listado/historial completo de visitas, cambios en moderación, cambios de reglas de negocio y rediseño de la ficha pública de reseñas (#77). No se agregan dependencias ni se prevén cambios de esquema o migraciones.

## Hallazgos que afectan el diseño

- La API ya tiene alta, consulta propia por ID, edición, borrado y subida/confirmación/eliminación de fotos. Sus permisos y ventanas ya aplican RN-13, RN-16, RN-17, RN-22 y RN-27.
- Falta una lista paginada de reseñas propias para que “Mis reseñas” permita volver a abrirlas. La respuesta de consulta propia tampoco incluye las fotos ya cargadas.
- La respuesta actual de visita confirmada solo trae `visitId`, `stampId`, `businessDate` y vencimiento del sello; no alcanza para mostrar el comercio, su menú y el plazo de reseña. Tampoco existe un historial de visitas en la web.
- El artefacto `docs/screens.md` deja sin definir el punto exacto de entrada. Para este ticket, se propone usar la visita confirmada y pasar su `visitId` al formulario; no se construirá un historial nuevo.
- La persona usuaria eligió mantener visibles los detalles opcionales en el paso 2, como muestra `docs/screens.md`. Esto difiere del criterio textual de #83 que pide opcionales plegados; durante la implementación se actualizará esa documentación para dejar asentada la decisión.

## Contratos y permisos

- Usar `createReviewRequestSchema`, `updateReviewRequestSchema`, `reviewResponseSchema` y los esquemas de fotos existentes en `packages/shared`. El cliente no sustituye las validaciones de la API.
- La creación sigue restringida a clientes activos y verificados, una visita propia, vigente y no anulada, sin reseña previa, fuera del comercio del que se es miembro (RN-08, RN-10, RN-11, RN-12, RN-22 y RN-27).
- Para habilitar la pantalla completa, agregar soporte de lectura estrictamente necesario dentro del módulo `reviews`: contexto de la visita propia para el formulario, listado paginado de reseñas propias y fotos de la reseña propia en el detalle. Mantener cada recurso limitado al usuario autenticado y verificado; no exponer datos privados en la ruta pública.
- La API sigue decidiendo si una edición o una foto se permite. La interfaz muestra el tiempo restante y deshabilita acciones según la respuesta, pero no autoriza por su cuenta.
- La eliminación conserva el borrado lógico, no libera la visita para una reseña nueva y quita las fotos del bucket conforme a RN-11, RN-13, RN-14 y RN-17.

## Diseño de implementación

1. **Datos para entrar y volver a la reseña:** completar los contratos/API de lectura faltantes indicados arriba, sin migración. El contexto de visita devuelve solo lo que hace falta para el encabezado (comercio, fecha, días restantes y menú disponible). “Mis reseñas” lista las propias con comercio, estado, texto breve, fechas y fotos/estado necesarios para editar o borrar. El detalle propio devuelve sus fotos ordenadas; si está oculta, no se entregan fotos para mostrarlas.
2. **Cliente y estado del formulario:** agregar hooks con `useSessionApiClient`, TanStack Query y esquemas compartidos para crear/editar/borrar y administrar fotos. El formulario usa React Hook Form y un reducer local para paso actual, reseña creada, archivos subidos y archivos pendientes. Crear primero la reseña para obtener su ID; después procesar las fotos en orden. Si falla una, conservar campos, ID y archivos pendientes, informar cuál falló y ofrecer reintentar solo esa foto. No reintentar subidas automáticamente porque cada URL firmada consume cupo.
3. **Preparación de fotos:** crear un preparador específico para reseñas, sin cambiar el recorte cuadrado de la foto de perfil. Respetar orientación, conservar proporción, limitar el lado mayor a 1280 px, validar el tipo y reducir hasta 2 MB. Reutilizar `uploadToSignedUrl` y el flujo API → Storage → confirmación; permitir quitar una foto antes de publicar o durante la ventana de edición.
4. **Pantallas y rutas:** agregar la ruta de creación con `visitId`, `/perfil/resenas` y la edición de una reseña propia. En Perfil, agregar el acceso “Mis reseñas” solo para cliente. En el resultado exitoso de la visita confirmada, ofrecer iniciar la reseña. Mantener carga, vacío, error, pérdida de sesión, vencimiento de la ventana y reintento accesibles.
5. **Edición, borrado y moderación:** precargar contenido y fotos propias; permitir editar hasta las 48 horas si la reseña está publicada; permitir borrar en cualquier momento tras un diálogo con consecuencias claras. Mostrar “Oculta por moderación” en el listado y detalle propio, sin ofrecer edición y sin revelar sus fotos.
6. **Accesibilidad:** controles de estrellas operables por teclado y con nombre/valor accesibles; errores asociados a sus campos; contador anunciado sin interrumpir cada pulsación; progreso con paso actual; confirmación de borrado en diálogo con foco administrado; anuncios de subida/error mediante regiones vivas. Ejecutar axe en los pasos, estados de error, listado y diálogo.

## Pruebas

- Esquemas/API: cliente propio ve solo sus reseñas; paginación estable; visita ajena, anulada, vencida o ya reseñada no brinda contexto utilizable; reseñas ocultas no exponen fotos; borrar conserva la visita ocupada; revalidación de propiedad y verificación.
- Preparador: conserva proporción y orientación, reduce lado mayor a 1280 px, valida JPG/PNG/WebP y límite final de 2 MB; cubre error de decodificación/canvas con dobles, sin depender del navegador real.
- Hooks: alta, edición, borrado e invalidación de `Mis reseñas` y ficha pública; subida firmada en orden; máximo tres; borrado de foto; error en una foto conserva contenido y no duplica el alta al reintentar.
- Formulario: navegación entre tres pasos, puntaje general y de producto obligatorios, productos válidos del menú, contador y límites, campos opcionales visibles en el paso 2, publicación y errores que devuelven al campo/paso correcto.
- Mis reseñas: editable con tiempo restante, vencida solo borrable, oculta por moderación sin fotos ni edición, vacío, carga, error y reintento; confirmación cancelar/borrar.
- axe sobre los estados principales y diálogo; teclado para estrellas, disclosures y modal; no agregar pruebas de denuncias (#84).

## Documentación y verificación

- Actualizar `docs/screens.md` para reflejar los opcionales visibles en el paso 2 y el punto de entrada acordado; actualizar `apps/web/README.md` y `CHANGELOG.md` en `[Sin publicar]`.
- `docs/business_rules.md` y `docs/roles.md` ya describen RN-10 a RN-17 y los permisos; actualizarlos solo si la implementación revela una discrepancia.
- Sin dependencias nuevas y sin cambios previstos en `apps/api/drizzle/`.
- Al implementar: `npm test`, `npm run lint`, `npm run typecheck` y los builds de los workspaces afectados; antes del PR, `/evaluate`.
- No hacer commit, push ni abrir PR sin la confirmación correspondiente.

## Estado

- [x] Issue #83, spec #23 y dependencia #77 revisados.
- [x] Rama creada desde `origin/develop` actualizado.
- [x] Rama avanzada por fast-forward al commit actual de `develop` antes de la verificación final.
- [x] Integración del avance posterior de `develop` hasta `c01ad84` (#216); se conservó el rediseño del resultado de escaneo y se agregó allí el acceso a reseñar.
- [x] Conflicto de presentación de opcionales consultado; se prioriza `docs/screens.md` por decisión de la persona usuaria.
- [x] Plan aprobado por la persona usuaria.
- [x] Implementación.
- [x] Verificación sin base: typecheck, lint, formato, pruebas unitarias de API y shared, pruebas web y scripts.
- [x] Pruebas de integración en la rama actualizada con `develop`: 28 archivos, 237 pruebas pasaron y 1 quedó omitida. La primera ejecución detectó una aserción de moderación con el esquema público; se corrigió para usar `ownReviewResponseSchema` y el reintento completo pasó.
- [x] Verificación completa del monorepo sobre `develop` `c01ad84`: `npm run build -w packages/shared`; luego `npm test` (API e integración: 622 pruebas y 1 omitida; web: 947; shared: 70; scripts: 85), `npm run lint` y `npm run typecheck` pasaron.
