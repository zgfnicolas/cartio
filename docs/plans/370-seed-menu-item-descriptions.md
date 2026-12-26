# Plan #370 · Descripciones de los platos del seed

## Problema
De los platos de las plantillas, solo 22 tenían descripción. El menú se veía pobre y el asistente tenía menos texto para buscar.

## Decisiones
- Una línea por plato, coherente con sus etiquetas, sin precios ni promociones (RN-30).
- Sin negaciones ("sin queso", "sin huevo"): la búsqueda por texto las tomaría como que el plato tiene ese ingrediente.

## Fases
Una sola: datos en `catalog/menus.ts` y un test que exige descripción en todos los platos.

## Verificación
Tests unitarios del seed y del oráculo. Quedan con Docker levantado los de integración (`seed`, `assistant-catalog`, `assistant-entity-linking`), y con clave del proveedor el eval de cobertura contra `docs/eval/assistant-baseline.md`.

## Fuera de alcance
Recargar dev y prod: correr el seed y el backfill de embeddings lo hace una persona.
