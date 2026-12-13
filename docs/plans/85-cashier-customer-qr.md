# Plan del #85 · Selector de comercio y Modo caja con el QR del cliente

Rama: `feat/85-selector-de-comercio-y-modo-caja`. Base: `develop` (`8fd1a2a`).

## 1. Identificar los comercios habilitados

- Listar las membresías de la cuenta verificada con `GET /api/v1/me/merchant-memberships`, usando los datos existentes del comercio y su relación con el usuario.
- Probar el aislamiento por sesión, el estado de los comercios y los permisos de la ruta.

## 2. Entrar y salir de caja

- Agregar el acceso desde el perfil y el selector privado en `/caja`. El selector identifica los comercios desactivados y permite abrir la caja de los activos.
- Usar `/caja/[merchantId]` para resolver el comercio en cada flujo y permitir volver al selector o salir al perfil.

## 3. Escanear y confirmar la visita

- Reutilizar el lector QR y los endpoints de vista previa y confirmación del #51. Mostrar el nombre de pila y pedir confirmación explícita antes de sumar un sello.
- Conservar la clave de idempotencia al reintentar una confirmación de resultado incierto. Informar si el QR dejó de servir, ya se sumó el sello del día o se perdieron los permisos.
- Mostrar el resultado confirmado por la API. La vista previa y la confirmación vigentes no entregan el progreso del cartón. El QR del comercio y la entrega de canjes pertenecen a los tickets #86 y #87.

## 4. Verificar y documentar

- Cubrir con pruebas de API y web el aislamiento, los estados de acceso, la lectura, la confirmación y los errores.
- Registrar los cambios en el contrato OpenAPI, la arquitectura, la matriz de permisos y el changelog.
