# Plan #371 · Mostrar la referencia del rango de precio

## Problema
La tarjeta y la ficha mostraban solo los signos; lo que significan lo oía únicamente un lector de pantalla.

## Decisiones
- Se muestra "hasta $15.000 por persona" junto a los signos, con las referencias de `PRICE_RANGE_REFERENCES`.
- El texto `sr-only` no cambia.

## Fases
Una sola: tarjeta, ficha, test y documentación.

## Verificación
Typecheck de `web` y tests de comercios, ficha y favoritos.

## Fuera de alcance
La tarjeta del mapa, que necesita el dato desde la API.
