---
name: pragmatic-engineering
description: Controlar la complejidad en Cartio — decidir cuánto construir sin caer en sobreingeniería ni en sub-ingeniería; veredicto (hacer ahora, versión mínima con tripwire, diferir con disparador, no hacer); YAGNI, KISS, regla de tres y abstracción equivocada, tecnología aburrida; puertas de una vía (modelo de datos, reglas RN, permisos, contrato OpenAPI, datos personales) frente a puertas de dos vías; matriz de casos borde (adversario, impacto, reversibilidad, detectabilidad, costo); lo que siempre se cubre (doble toque, otro usuario por ID, token reutilizado, día de Argentina, concurrencia en sellos) y lo absurdo; validar en la frontera con Zod y confiar adentro; tripwires con vencimiento, arreglos manuales seguros y ADR de complejidad. Usala siempre que alguien proponga una capa, un patrón, una dependencia, una configuración, una abstracción o un "¿y si pasa X?", o cuando un PR parezca de más o de menos, aunque el pedido solo diga "¿hace falta?", "por las dudas", "hagámoslo genérico" o "¿esto escala?".
---

# Ingeniería pragmática en Cartio

Adaptada a Cartio. Mandan `AGENTS.md`, `docs/business_rules.md`, `docs/sad.md`, los ADR y el plan activo en `docs/plans/`. Esta skill decide **cuánto** construir; el cómo está en las demás.

**Objetivo:** la solución más simple que cumple los requisitos reales y deja abierto el cambio. Cartio lo hacen 4 personas en 3 semanas con servicios gratuitos: cada capa, flag o dependencia se paga todos los días.

**Prioridades:** integridad de sellos, canjes y datos, y seguridad (no negociables) → valor entregado hoy → facilidad de cambio → simplicidad → rendimiento medido → generalidad.

## 0. Formato de la respuesta
1. **Veredicto:** hacer ahora · versión mínima ahora + tripwire · diferir con un disparador explícito · no hacer.
2. **Justificación** en 3 a 5 líneas, nombrando el eje que decide (matriz de la referencia).
3. Si se hace la versión compleja: un ADR de complejidad con evidencia, costo y plan de salida.
4. Si se difiere: el disparador medible y dónde se mira.

## 1. Reglas duras
- Toda complejidad nueva nombra el problema actual que resuelve y su evidencia: una regla del PRD, un incidente o una medición. "Por las dudas" no es evidencia.
- Lo no negociable se cubre siempre, aunque parezca improbable: las reglas inviolables de AGENTS.md (RN-01, RN-02, RN-03, RN-10, RN-11, RN-30), autorización por objeto, idempotencia de lo reintentable y datos personales.
- Un caso que alguien puede provocar a propósito se evalúa con la probabilidad de un atacante, no la de un usuario normal. Sumar sellos sin visita es un vector, no un caso borde.
- Se valida en la frontera (Zod en rutas y variables de entorno); adentro se confía en los tipos. Lo "imposible" es un bug visible (`never`, excepción), no código de rescate.
- Ante datos inesperados, se rechaza con un error claro (RFC 9457) antes que adivinar.
- Las decisiones caras de revertir se diseñan ahora; las baratas se toman simples y se revisan después.
- Ninguna abstracción sin dos usos reales o una razón de frontera (tests, contrato, módulo). La arquitectura en capas por módulo (ADR 0008) ya es la estructura: no se agregan capas encima.
- Agregar una dependencia, un servicio o un orquestador requiere confirmación (AGENTS.md › Límites) y un motivo medido.

## 2. Antes de escribir código
1. ¿Qué problema concreto y actual resuelve? ¿Dónde está la evidencia?
2. ¿Es una puerta de una vía? Si lo es, se diseña ahora.
3. ¿Cuál es la solución más simple que funciona hoy: una función, una query, una constraint?
4. Si es un caso borde, ¿qué veredicto da la matriz: cubrir, rechazar, tripwire o ignorar?
5. ¿Es código duplicado (tolerable) o una regla de negocio duplicada (se centraliza ya)?
6. ¿Alguien del equipo lo entiende en 10 minutos?
7. ¿Qué disparador haría revisar la decisión, y quién lo mira?

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/deciding-and-edge-cases.md](references/deciding-and-edge-cases.md) | Principios bien aplicados, puertas de una y dos vías en Cartio, cuándo sí se justifica la complejidad, matriz de casos borde, catálogo de lo que siempre se cubre y de lo absurdo |
| [references/boundaries-tripwires-and-adr.md](references/boundaries-tripwires-and-adr.md) | Validar en la frontera y confiar adentro, tripwires con vencimiento, arreglos manuales seguros, ADR de complejidad, señales de sobre y sub-ingeniería, frases para PRs, antipatrones y Definition of Done |
