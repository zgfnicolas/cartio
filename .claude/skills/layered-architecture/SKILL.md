---
name: layered-architecture
description: Arquitectura en capas por módulo de la API de Cartio (ADR 0008) — rutas, controlador, servicio y repositorio con dependencias solo hacia abajo, módulos que se usan por su servicio y nunca por su repositorio, composition root en el arranque con funciones fábrica, transacciones abiertas en el servicio con db.transaction y repositorios que reciben tx, reglas puras extraídas a <modulo>.rules.ts, comunicación entre módulos (llamada al servicio, eventos después del commit, outbox), errores y contexto en los bordes, reglas de dependencia verificadas con ESLint, y tests por capa. Usala siempre que crees un módulo, decidas dónde va una pieza de código, un módulo necesite datos o acciones de otro, aparezca una dependencia circular, una transacción que toca varias tablas, o se revise si el código respeta las capas, aunque el pedido solo diga "¿dónde pongo esto?", "este servicio está muy grande" o "refactor".
---

# Arquitectura en capas por módulo

Adaptada a Cartio. La estructura ya está decidida en `AGENTS.md`, `docs/sad.md` y `docs/adr/0008-layered-architecture-per-module.md`: esta skill dice cómo aplicarla y hacerla cumplir, no la reemplaza. Cambiar la forma de los módulos (agregar carpetas `domain/`, puertos, otra capa) es un cambio de arquitectura: va a un ADR nuevo y a `docs/sad.md`.

**Regla rectora:** las capas existen para controlar las dependencias y la dirección del cambio, no para multiplicar archivos.

**Prioridades:** correctitud → cohesión → límites verificables → testeabilidad → simplicidad.

## 0. La forma fija de un módulo
Módulos: `auth`, `merchants`, `menu`, `stamps`, `redemptions`, `reviews`, `assistant`, `admin`, `home` (`apps/api/src/modules/<module>/`). `home` junta datos de otros módulos y no tiene repositorio.

| Archivo | Hace | Puede importar | No puede |
|---|---|---|---|
| `<module>.routes.ts` | Método, path, política de permisos, esquema Zod | Controlador, middlewares, esquemas | Lógica, Drizzle, repositorios |
| `<module>.controller.ts` | HTTP ↔ servicio: datos validados → servicio → status y body | El servicio (por sus deps), tipos | Drizzle, repositorios, `db` |
| `<module>.service.ts` | Reglas de negocio (RN-xx), autorización por objeto, transacciones | Su repositorio, servicios de otros módulos, `<module>.rules.ts`, errores de dominio | `express`, `req`/`res`, repositorios ajenos |
| `<module>.repository.ts` | Única capa con Drizzle; recibe `tx` si participa de una transacción | Drizzle, el esquema de `src/db/schema/` | Servicios, controladores |
| `<module>.rules.ts` (opcional) | Reglas puras: sin base, sin HTTP, sin reloj implícito | Tipos y errores | Todo lo demás |

Dependencias solo hacia abajo: rutas → controlador → servicio → repositorio. Un módulo usa a otro **por su servicio**. `packages/shared` no importa de `apps/`, y la web no importa de la API: comparten tipos solo por `packages/shared`.

## 1. Reglas duras
- Nada de Drizzle fuera de los repositorios; nada de `req`, `res` ni `express` en los servicios.
- Un módulo nunca importa el repositorio de otro ni escribe en sus tablas: le pide al servicio dueño.
- Sin dependencias circulares entre módulos. Si A llama a B y B llama a A, la frontera está mal trazada (ver [references/use-cases-and-transactions.md](references/use-cases-and-transactions.md)).
- La transacción la abre el servicio que coordina el caso de uso: `db.transaction(async (tx) => …)`, pasando `tx` a los repositorios y a los servicios de otros módulos que participan. Nunca la abren el controlador ni el repositorio.
- Nada lento ni externo dentro de una transacción: los correos, el proveedor de IA y Storage van después del commit.
- La entrada se valida en la ruta (Zod); el servicio recibe datos ya validados más el actor (usuario y comercio del token, nunca del body).
- La autorización por objeto vive en el servicio o en la consulta del repositorio; la política de la ruta es solo la primera barrera.
- Los servicios lanzan errores de dominio; el único traductor a HTTP es el middleware de errores.
- Una composition root identificable (`createDeps` en el arranque): los servicios reciben sus dependencias por funciones fábrica. Nada de instanciar infraestructura dentro de un servicio.

## 2. Cuánta estructura dentro del módulo
Todos los módulos tienen los cuatro archivos; lo que cambia es cuánto se extrae adentro, y se extrae solo con una razón concreta:

| Situación | Qué hacer |
|---|---|
| CRUD con reglas triviales (`menu`, buena parte de `admin`) | Servicio delgado; nada más |
| Una regla que no depende de la base ni de HTTP (RN-02 día de negocio, RN-03 vencimiento del QR, RN-09 sellos que vencen antes primero, RN-13 ventana de 48 h) | Función pura en `<module>.rules.ts`, testeada sin dobles |
| Un servicio que pasa las ~400 líneas | Partirlo por caso de uso dentro del módulo (`redemptions.request.ts`, `redemptions.deliver.ts`), con el mismo `<module>.service.ts` como entrada |
| Un segundo consumidor del mismo caso de uso (HTTP + una tarea programada) | Ambos llaman al mismo servicio |

Eliminar una capa vacía o una abstracción que no sirve también es una refactorización válida.

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/enforceable-rules.md](references/enforceable-rules.md) | Configuración de ESLint que hace cumplir las capas, opción con dependency-cruiser, qué revisar en un PR |
| [references/use-cases-and-transactions.md](references/use-cases-and-transactions.md) | Servicio con fábrica y transacción, comunicación entre módulos, eventos y outbox, errores y contexto, composition root, tests por capa, antipatrones, Definition of Done |

Skills relacionadas: `new-endpoint` (paso a paso para una ruta), `express-backend-engineering`, `typescript-engineering`, `api-engineering`, `codebase-design` y `improve-codebase-architecture` (módulos profundos y refactors).
