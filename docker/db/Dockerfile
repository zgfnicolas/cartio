# PostgreSQL 17 con PostGIS (imagen oficial) + pgvector (paquete de PostgreSQL).
# Usar la misma versión mayor de PostgreSQL que el proyecto de Supabase.
# 17-3.7 (Debian trixie): los tags 17-3.5 y 17-3.6 ya no reciben parches. Ver docs/stack.md.
FROM postgis/postgis:17-3.7
RUN apt-get update \
 && apt-get install -y --no-install-recommends postgresql-17-pgvector \
 && rm -rf /var/lib/apt/lists/*
