# 4.5 · Historial de visitas (#54)

## Fase 1 · Contratos y permisos

- `GET /api/v1/me/visits` lista las visitas propias del cliente de la sesión y devuelve el comercio de cada visita.
- `GET /api/v1/merchants/:merchantId/visits` lista las visitas del comercio activo para su dueño.
- Validar la consulta y la respuesta con Zod. Incluir el identificador, el instante de registro, el día de negocio y la marca de anulación.

## Fase 2 · Consultas y paginación

- Usar el módulo `stamps` y los índices existentes por cliente y comercio. Incluir las visitas anuladas (RN-25).
- Ordenar por instante de registro y UUID descendentes. Mantener la precisión de PostgreSQL en el cursor. Ofrecer 20 visitas por defecto y un máximo de 50 por página.

## Fase 3 · Pruebas de aceptación

- Probar aislamiento entre clientes y comercios, permisos de dueño, listas vacías y visitas anuladas.
- Verificar cursores inválidos, límites y páginas con timestamps iguales o separados por microsegundos.

## Fase 4 · Documentación y verificación

- Actualizar OpenAPI, SAD y changelog. Ejecutar pruebas, lint, chequeo de tipos y compilación con Node 26. Completar `/evaluate` antes de abrir el PR.

El alcance corresponde a la API de lectura y reutiliza el esquema existente. La anulación y las pantallas corresponden a sus propios tickets.
