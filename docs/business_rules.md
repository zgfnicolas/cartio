# Reglas de negocio

Cada regla tiene un ID que se cita en el código (`// RN-02`) y en el nombre de su test (`rn02 rechaza la segunda visita del día`).

## Visitas y sellos

### RN-01 — Solo el servidor suma sellos
Un sello existe solo si la API registra una visita válida, por uno de los dos métodos: el empleado escanea el QR del cliente, o el cliente escanea el QR del local. El celular nunca suma sellos por su cuenta.
- Origen: decisión del equipo (fidelización no falsificable)
- Se aplica en: `stamps.service.ts`

### RN-02 — Una visita por día por comercio
Un cliente suma como máximo una visita, y por lo tanto un sello, por día en cada comercio. El día se calcula en hora de Argentina (RN-40). Un segundo intento el mismo día responde 409.
- Origen: decisión del equipo
- Se aplica en: restricción `uq_visits_customer_merchant_business_date` (`UNIQUE (customer_id, merchant_id, business_date)`) de `visits` y en `stamps.service.ts`

### RN-03 — Tokens de QR de un solo uso
Los tokens de los dos QR los firma el servidor, vencen a los 60 s y se pueden usar una sola vez. Un token vencido o usado se rechaza.
- Se aplica en: `stamps.service.ts` (tabla `qr_tokens`)

### RN-04 — Geocerca del método B
Para sumar un sello escaneando el QR del local, la ubicación del cliente tiene que estar a menos de 150 m del comercio. Sin ubicación, se ofrece el método A.

### RN-05 — Un sello por visita, sin importar el monto
Cada visita válida suma exactamente un sello, independientemente de lo que se gastó.
- Origen: decisión del equipo (2026-11-27)

### RN-06 — Vencimiento de los sellos
Los sellos vencen a los 180 días de obtenidos (configurable por comercio en `stamp_programs.expiration_days`). El saldo cuenta solo los sellos sin canjear y sin vencer.

### RN-08 — Separación de funciones en la caja
Un empleado o dueño no puede confirmar una visita propia en el comercio donde trabaja.

## Canjes

### RN-07 — Canje en dos pasos
El cliente pide el canje y se crea un canje pendiente con un código que vence a los 15 min. Los sellos se descuentan recién cuando el empleado lo marca como entregado; si vence, no se descuenta nada.

### RN-09 — Se descuentan los sellos más viejos
Al entregar un canje se marcan como usados los N sellos más antiguos del cliente en ese comercio (N = costo de la recompensa), bloqueándolos dentro de la transacción para que dos canjes simultáneos no usen los mismos.

## Estados

```
Canje:  pendiente → entregado
        pendiente → expirado
Visita: registrada (no se edita; un sello mal cargado se anula y queda en el historial)
```

## Reseñas

### RN-10 — Solo con visita verificada
Toda reseña está asociada a una visita registrada del mismo cliente en el mismo comercio. Sin visita, la API rechaza la reseña.

### RN-11 — Una reseña por visita
Una visita admite una sola reseña (`reviews.visit_id` es único).

### RN-12 — Ventana de 7 días
Una visita se puede reseñar durante los 7 días siguientes.

### RN-13 — Edición por 48 horas
El autor puede editar su reseña durante las 48 h siguientes a publicarla.

### RN-14 — Puntuación visible desde 3 reseñas
La puntuación de un comercio o de un plato se muestra cuando tiene al menos 3 reseñas; antes figura como "Nuevo".

### RN-15 — Puntaje ajustado para comparar
Para ordenar y recomendar se usa el promedio bayesiano: puntaje = v/(v+m)·R + m/(v+m)·C, con R el promedio del ítem, v su cantidad de reseñas, C el promedio general y m = 5.

## Comercios y usuarios

### RN-20 — Alta de comercios por el administrador
Los comercios y sus dueños los da de alta un administrador; no hay autoregistro de comercios.

### RN-21 — Empleados invitados por el dueño
Un dueño invita empleados por email; quitar un empleado le saca el acceso en el siguiente pedido.

### RN-22 — Email verificado
Un cliente con el email sin verificar puede navegar, pero no puede sumar sellos ni reseñar.

## Asistente de IA

### RN-30 — Solo datos del sistema
El asistente responde únicamente con comercios, platos y reseñas que existen en la base, citando cada uno. Si no hay datos, lo dice. El texto de las reseñas se trata como dato, nunca como instrucción.

### RN-31 — Límite de uso
Cada cliente puede hacer hasta 20 consultas por día al asistente.

## Tiempo

### RN-40 — Zona horaria del negocio
Todas las reglas que hablan de "día" u "horario" (visita del día, abierto ahora, vencimientos) se calculan en `America/Argentina/Buenos_Aires`. La base guarda las fechas en UTC.
