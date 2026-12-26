# Plan #382 · Ver y cerrar mis sesiones

## Problema
Quien inicia sesión no puede ver dónde está abierta su cuenta ni cerrarla en otro dispositivo.

## Decisiones
- Una sesión es una familia de refresh (GLOSSARY: `Session`). Su estado y sus fechas salen de las filas de `sessions`: sin migraciones.
- `GET /me/sessions`, `DELETE /me/sessions/:sessionId` y `POST /me/sessions/revoke-others`. El usuario y la sesión actual salen del token.
- Se listan las activas y las últimas 10 cerradas o vencidas.
- Del `User-Agent` se guarda el texto recortado a 512 caracteres y solo salen navegador y sistema. Sin IP ni ubicación. La baja lo borra (RN-23).
- Cerrar bloquea primero al usuario, igual que el refresh.
- Cuentas de demo con `DEMO_MODE`: solo se ve y se cierra la sesión actual, porque la comparten varias personas.

## Fases
1. Contrato y API.
2. Web: pantalla `/perfil/sesiones` y acceso desde el perfil.
3. Documentación: PRD (HU-30), roles, SAD, modelo de datos, pantallas, términos y CHANGELOG.

## Fuera de alcance
IP y ubicación, aviso por mail de un inicio nuevo, cierre de sesiones ajenas por el admin y purga de sesiones viejas.

## Verificación
Unitarios e integración de `auth`, typecheck de los workspaces tocados y `lint:changed`.
