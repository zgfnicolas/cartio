# 5.2 · Cartones del cliente (#56)

## Fase 1 · Contrato y permisos

- Exponer `GET /api/v1/me/stamp-cards` para el cliente de la sesión. Validar una consulta sin parámetros y responder con `Cache-Control: no-store`.

## Fase 2 · Saldo y recompensas

- Usar un mismo instante para contar sellos vigentes y calcular su próximo vencimiento. Excluir los usados, anulados y vencidos (RN-06, RN-25).
- Mostrar cartones de comercios desactivados y con saldo cero. Consultar las recompensas activas del #55 e informar el faltante de sellos (HU-08, RN-24).
- Preparar el filtro de sellos elegibles del módulo `redemptions` para su reutilización al implementar #57.

## Fase 3 · Pruebas

- Probar permisos y aislamiento, saldo y vencimiento, comercios desactivados, recompensas inactivas y parámetros ajenos al contrato.

## Fase 4 · Documentación y verificación

- Actualizar OpenAPI, SAD y changelog. Ejecutar pruebas, lint, tipos, compilación y la revisión previa al PR.
