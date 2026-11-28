# 2. PostgreSQL con PostGIS y pgvector como única base de datos

Fecha: 2026-11-27
Estado: Aceptada

## Contexto
El dominio es relacional (comercios, visitas, sellos, canjes, reseñas) y necesita transacciones e integridad referencial. Además hay que buscar comercios por distancia y reseñas por similitud de significado para el asistente de IA.

## Opciones consideradas
1. PostgreSQL + PostGIS + pgvector
2. MongoDB (Atlas) con índices geográficos y Vector Search
3. PostgreSQL + una base vectorial aparte

## Decisión
PostgreSQL 17 con las extensiones PostGIS y pgvector, en Supabase en producción y en Docker en desarrollo.

## Motivos
- Transacciones ACID y restricciones (`UNIQUE` de la visita del día) que hacen cumplir reglas desde la base.
- Distancias y búsqueda semántica en el mismo motor y en la misma consulta.
- Supabase ofrece las dos extensiones en su plan gratuito.

## Consecuencias
- (+) Un solo motor que operar, respaldar y conocer.
- (−) No hay imagen oficial de Docker con las dos extensiones: se construye una propia (`docker/db/Dockerfile`).
- (−) El plan gratuito de Supabase pausa el proyecto tras una semana con poca actividad.
