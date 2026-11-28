# 8. Arquitectura en capas por módulo en la API

Fecha: 2026-11-27
Estado: Aceptada

## Contexto
Dos personas escriben la API en paralelo, con agentes de IA como ayuda. Hace falta una estructura predecible que se pueda revisar rápido.

## Opciones consideradas
1. Capas por módulo: rutas, controlador, servicio, repositorio
2. Arquitectura hexagonal completa (puertos y adaptadores)
3. Rutas con la lógica adentro

## Decisión
Cada módulo de `apps/api/src/modules/` tiene rutas, controlador, servicio y repositorio; las dependencias van hacia abajo, los módulos se usan entre sí por sus servicios y las dependencias se inyectan con funciones fábrica.

## Motivos
- Separa HTTP, reglas de negocio y acceso a datos sin la ceremonia de la hexagonal.
- Los servicios se testean con repositorios falsos y un reloj controlado.
- La misma forma en todos los módulos simplifica las revisiones y las instrucciones a los agentes.

## Consecuencias
- (+) Cada regla de negocio tiene un único lugar: el servicio.
- (−) Más archivos por módulo que en una API mínima.
