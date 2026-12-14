# 5.1 · Recompensas del comercio (#55)

## Fase 1 · Contratos y permisos

- Crear, editar y desactivar recompensas con el módulo `redemptions` y contratos Zod.
- Limitar las tres operaciones al dueño verificado del comercio activo (RN-22, RN-24).

## Fase 2 · Reglas de negocio y transacciones

- Reutilizar el esquema y revalidar al dueño en cada transacción. Al crear, bloquear el producto para coordinarse con el archivado.
- Exigir un producto vigente del mismo comercio y un costo de 1 a 50 sellos. Si el nombre por defecto no cumple el mínimo, pedir un nombre explícito.
- Conservar la identidad del producto y el estado y costo guardados de los canjes existentes (RN-07, RN-26).

## Fase 3 · Pruebas de aceptación

- Verificar permisos, errores HTTP, límites de costo, nombres y productos archivados o ajenos.
- Probar la preservación de canjes y las carreras con archivado, cambio de dueño y desactivación de comercio en PostgreSQL desechable.

## Fase 4 · Documentación y revisión

- Actualizar OpenAPI, SAD, la matriz de permisos y el changelog. Ejecutar pruebas, lint, tipos y compilación. Completar `/evaluate` antes del PR hacia `develop`.
