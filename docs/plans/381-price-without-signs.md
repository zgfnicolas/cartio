# Plan #381 · Precio sin los signos

## Problema
Los signos `$`, `$$` y `$$$` chicos al lado de la referencia en pesos se ven mal y descuadran la tarjeta.

## Decisiones
- La tarjeta, el mapa y la ficha muestran solo la referencia: "Hasta $15.000 por persona". El importe ya lleva su `$`.
- En la tarjeta y el mapa va en su propio renglón, para no dejar un separador colgado.
- Los filtros y el asistente siguen con `$` a `$$$$`.

## Fases
Una sola: formateador, tres pantallas, tests y documentación.

## Verificación
`lint:changed`, typecheck de `web` y tests de comercios, ficha y etiquetas.
