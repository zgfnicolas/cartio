# Plan de recuperación de contraseña y bienvenida del dueño

Ticket #38 · Rama `feat/38-recuperacion-de-contrasena-y-bienvenida-del-dueno`

1. Agregar `POST /api/v1/auth/forgot-password` con email normalizado, respuesta `202` uniforme y cupos de 3 por hora por email y 10 por hora por IP. Encolar el correo después de responder. Guardar el hash del token `password_reset`, válido por una hora.
2. Agregar `POST /api/v1/auth/reset-password`. Consumir el token, actualizar el hash Argon2id, invalidar los enlaces de recuperación restantes y revocar todas las sesiones en una transacción. Vincular los JWT nuevos con su familia. Validar los JWT anteriores sin familia contra el momento del último cambio de contraseña registrado.
3. Preparar la bienvenida en el servicio de autenticación. Si la cuenta aún no está verificada, la operación prepara el correo y emite un token `email_verification` válido por 24 h. En el #42, el token se guarda en la transacción del alta y el correo se encola después del commit. La pantalla `/definir-contrasena` del #73 usa `POST /api/v1/auth/verify-email`. Ese endpoint consume el token, verifica el email, define la contraseña y revoca sesiones. La recuperación ordinaria deja intacto el estado de verificación.
4. Probar los flujos con reloj controlado, transporte simulado y PostgreSQL efímero. Verificar cuotas, vencimientos, consumo único, concurrencia y revocación. Publicar el contrato en OpenAPI y actualizar la documentación.
