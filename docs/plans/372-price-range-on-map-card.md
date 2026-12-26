# Plan #372 · Rango de precio en la tarjeta del mapa

## Problema
La tarjeta del mapa no mostraba el rango de precio.

## Decisiones
- `GET /merchants/map` ya envía `priceRange` (reutiliza los campos de la tarjeta del listado): el cambio es solo de la web.
- Mismo formato que en el listado, con texto propio para el lector de pantalla.

## Fases
Una sola: tarjeta del mapa, test y documentación.

## Verificación
Typecheck de `web` y tests del mapa.
