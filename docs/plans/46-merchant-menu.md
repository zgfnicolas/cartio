# Plan: menú del comercio

Fecha: 2026-12-06 · Issue: #46 (spec #16) · Rama: `feat/46-menu-del-comercio` · Estado: Implementado; pendiente de validar integración

## Contexto y alcance

El ticket implementa el módulo `menu` de la API. El esquema de `menu_categories`, `menu_items` y `rewards` ya existe; no se anticipan cambios de esquema ni migraciones. `develop` se actualizó antes de crear la rama e incluye los tickets #39, #43 y #44.

Incluye:

- lectura pública del menú de un comercio activo, agrupado por categorías y productos ordenados;
- alta, edición y orden de categorías y productos por el dueño verificado;
- marcar y desmarcar un producto agotado, que sigue visible en el menú;
- archivar un producto sin borrarlo y desactivar sus recompensas dentro de la misma transacción (RN-26);
- foto del producto con el adaptador de Storage existente y validación del archivo subido (RN-17).

Queda fuera: interfaz web, filtros/listados de comercios, perfil y horarios, configuración del programa de sellos, administración de recompensas, embeddings/búsqueda semántica y baja física de productos o categorías. No se modifican tickets ajenos; los cambios al adaptador de Storage se limitan a habilitar las fotos de productos de este módulo.

## Contrato y permisos

- Agregar contratos Zod de request/response en `packages/shared`, exportarlos desde el índice compartido y registrarlos en OpenAPI.
- Lectura pública: `GET /api/v1/merchants/:slug/menu`. Devuelve categorías ordenadas y productos no archivados; los agotados siguen presentes con `available: false`. Un comercio inexistente o inactivo responde 404. Se mantiene el contrato de ficha #43 separado y no se modifica su respuesta.
- Gestión autenticada bajo `/api/v1/merchants/:merchantId/menu`: el dueño verificado crea/edita/reordena categorías y productos, cambia disponibilidad, archiva y gestiona la foto. El `merchantId` sale del path y se autoriza con `requireMembership(['owner'])` y `requireVerified()`.
- La respuesta nunca incluye productos archivados en lectura pública. El panel puede consultar los archivados en un recurso de gestión para evitar crear duplicados y permitir mantener el historial.
- La pertenencia de la categoría al comercio y la del producto al comercio se validan en el servicio/repositorio; errores de recursos de otro comercio no revelan su existencia (404). Los errores de entrada usan el formato RFC 9457 y validación estricta.

## Diseño de implementación

1. **Contratos:** crear `packages/shared/src/menu.ts` con esquemas estrictos para categorías, productos, cambios de orden, disponibilidad, archivo, fotos y menú público. Usar las etiquetas cerradas y límites existentes en `docs/data_model.md` y reflejar precio en centavos como entero no negativo.
2. **Módulo por capas:** crear `apps/api/src/modules/menu/` con rutas, controlador, servicio y repositorio. El repositorio concentra Drizzle; el servicio aplica las reglas y transacciones. Conectar el router mediante la composición existente en `app.ts`/`server.ts`, sin mezclar el repositorio con `merchants`.
3. **Categorías y productos:** soportar creación y edición, además de reordenamiento explícito con valores validados y atómicos por comercio. Los productos requieren una categoría del mismo comercio. Mantener las puntuaciones y reseñas existentes, sin permitir que el request las escriba.
4. **Agotado y archivo:** `available = false` solo cambia la presentación; no oculta ni borra el producto. Archivar establece `archived_at` y desactiva las recompensas activas que apuntan a ese producto en una única transacción. No se cancelan canjes pendientes (RN-26).
5. **Fotos:** reutilizar `ImageStorage` y la validación de tipo/tamaño de RN-17. La API genera la ruta; al confirmar, comprueba que pertenece al comercio/producto, valida el objeto en Storage y vuelve a validar dueño, comercio activo y producto dentro de la transacción antes de guardar `photo_url`. La URL pública se construye al responder. El cliente no puede enviar una URL arbitraria ni una ruta de otro producto.
6. **Permisos concurrentes:** como en #43/#44, volver a comprobar cuenta activa/verificada, comercio activo y membresía de dueño dentro de la transacción que modifica el menú, para que una revocación entre middleware y escritura no autorice la operación.

## Pruebas

- Tests unitarios del servicio con repositorios falsos: límites y etiquetas; categorías y productos; pertenencia de categoría; orden; disponibilidad; archivo que desactiva recompensas (RN-26) y conserva canjes; errores de Storage.
- Tests HTTP de integración con Testcontainers: lectura pública; escritura permitida al dueño verificado; 401 sin sesión; 403 sin rol suficiente; 404 para otro comercio, comercio inactivo o recurso ajeno; 400 de validación; productos archivados fuera de la lectura pública y agotados aún visibles.
- Para fotos: tipo/tamaño inválidos, ruta ajena y subida válida; sin Storage configurado no se guarda una foto inválida.
- Actualizar o agregar únicamente fixtures del módulo si hacen falta para preparar filas válidas.

## Documentación y verificación

- Actualizar `CHANGELOG.md` y el README del módulo. `docs/roles.md`, `docs/business_rules.md` y `docs/data_model.md` ya contienen los permisos, RN-26 y el esquema; solo se modifican si aparece una discrepancia real.
- Sin cambios de base previstos. Si se descubre una necesidad de esquema, detenerse y presentar la migración como trabajo aparte.
- Verificar con `npm test`, `npm run lint`, `npm run typecheck` y `npm run build`; antes del PR, correr `/evaluate`.
- No hacer commit, push ni PR sin la confirmación correspondiente.

## Estado

- [x] Issue #46 y spec #16 leídos.
- [x] Rama creada desde `origin/develop` actualizado.
- [x] Plan aprobado por la persona usuaria.
- [x] Implementación; unit tests, typecheck y build de la API pasan.
- [ ] Test de integración en la base efímera de Testcontainers, pendiente de autorización para ejecutar operaciones de base.
