# 3. Drizzle ORM 0.45 para el acceso a datos

Fecha: 2026-11-27
Estado: Aceptada

## Contexto
La API necesita consultas tipadas, migraciones versionadas y soporte para columnas de PostGIS (`geometry`) y pgvector (`vector`).

## Opciones consideradas
1. Drizzle ORM 0.45
2. Prisma 7
3. Prisma 8 o Drizzle 1.0 (en release candidate)

## Decisión
Drizzle ORM 0.45.x con drizzle-kit 0.31.x.

## Motivos
- Tipos nativos `vector` y `geometry`, índices HNSW y GIST en el esquema y funciones como `cosineDistance`.
- Prisma 7 trata ambos tipos como `Unsupported`, lo que obliga a escribir en SQL crudo todas las consultas de distancia y similitud.
- La política de versiones descarta las releases candidatas.

## Consecuencias
- (+) Las consultas del mapa y del asistente quedan tipadas.
- (−) Drizzle no tiene el tipo `geography`: para medir en metros se castea dentro de `sql`.
- (−) Las extensiones se crean en una migración escrita a mano.
