# Plan: desacoplar las dependencias de los tickets del MVP

Fecha: 2026-12-01 · Spec: #119 (sin issue propio: se pidió no crear specs ni tickets nuevos) · Rama: `chore/119-desacopla-dependencias-de-tickets` · Estado: En revisión

## Contexto
Los 81 tickets de los specs 1 a 14 estaban encadenados:
- **el camino crítico tenía 18 tickets:** 28 → 29 → 30 → 32 → 34 → 35 → 36 → 39 → 42 → 43 → 46 → 60 → 99 → 100 → 101 → 102 → 107 → 108;
- **al empezar se podía tomar un solo ticket**, y en los primeros 7 niveles había entre 1 y 3 tickets disponibles para 4 personas;
- **79 de las 142 dependencias cruzaban de un spec a otro.**

Casi ninguna era de código:
- **Datos para probar:** "para una reseña necesito una visita, y para una visita, un comercio dado de alta". Pero la base ya tiene todas las tablas desde la Fase 2.
- **La forma de una respuesta:** la web esperaba el endpoint real, cuando solo necesitaba saber qué devuelve.

## Decisión
**Un ticket queda bloqueado solo si usa código que escribe el otro.** No se crean specs ni tickets nuevos. Lo que hace falta entra como alcance de tickets existentes o como regla de trabajo:

| Qué | Dónde | Qué libera |
|---|---|---|
| Fixtures de prueba (usuarios, comercios, membresías, productos, visitas, sellos) y un helper de sesión | Alcance de **#33** | Ningún ticket de la API espera a otro para tener datos |
| Núcleo de auth: hash de contraseñas, firma y verificación de tokens, `requireAuth`, `requireRole` y `requireMembership` | **#39** pasa a la base y depende solo de #32 | Login ya no espera al registro; comercios, sellos, canjes, reseñas, favoritos y métricas ya no esperan a toda la cadena de auth |
| Adaptador de Storage | Alcance de **#34** | #40, #44 y #62 ya no dependen entre sí |
| El esquema Zod de un endpoint lo escribe el primero que lo necesita; la web usa MSW | Regla en CONTRIBUTING | Ningún ticket de la web espera a un ticket de la API |

La integración la cuidan tres cosas:
- el esquema compartido, que es uno solo;
- un test en la API que valida cada respuesta contra ese esquema;
- el E2E (#107).

## Dependencias que quedan
**Base:**
- #28 → #29 → #30 → (#31, #32, #33);
- #32 → #34 y #39;
- #69 → #70 y #71.

**Entre specs:**
- **#42 → #38:** el alta manda la bienvenida del dueño;
- **#59 → #41 y #48:** las cancelaciones engancham la baja del usuario y la desactivación del comercio;
- **#66 → #53:** la denuncia automática se dispara al anular una visita;
- **#104 → #99:** el seed calcula los embeddings con ese pipeline;
- **#107 → #84, #93, #97, #101, #102 y #104:** el E2E prueba todo integrado.

**Dentro de cada spec, solo la cadena del dominio:**
- **API:** #35 y #36 → #37; #45 → #47; #42 → #48; #51 → #52; #56 → #57 → #58; #60 → #61 a #65; #99 → #100 → #101 → #103.
- **Web:** #75 → #78 y #95; #76 → #77 → #83 y #84; #81 → #82; #85 → #86 a #91; #92 → #93; #97 → #98.

La tabla completa está en `scripts/github/dependency-data.mjs`.

## Resultado esperado
| | Antes | Después |
|---|---|---|
| Camino crítico | 18 tickets | **9** |
| Tickets por nivel | 1, 2, 2, 2, 3, 2, 1, 4… | 1, 2, 3, **15, 19, 22**, 12, 5, 2 |
| Nivel en que empiezan los specs de la web (8 a 11) | 2 a 13 | 2 a **4** |

**Carriles sugeridos, después de la base:**
- **Back 1:** cuenta → reseñas → asistente API;
- **Back 2:** comercios → sellos → canjes → favoritos y métricas → mapa API;
- **Front 1:** cuenta web → descubrimiento → cliente;
- **Front 2:** comercio y administración → mapa web → asistente web.

## Pasos
- [x] `scripts/github/gh.mjs`: los helpers de `gh` que antes estaban dentro de `sync-board.mjs`, ahora compartidos.
- [x] `scripts/github/dependency-data.mjs`: el grafo y el alcance que suman #33, #34 y #39.
- [x] `scripts/github/sync-dependencies.mjs`. Por defecto simula; con `--apply`:
  - agrega y saca las relaciones de bloqueo nativas de GitHub;
  - reescribe la sección `## Blocked by` de cada ticket;
  - agrega a #33, #34 y #39 la sección de alcance;
  - es idempotente.
- [x] `scripts/github/sync-dependencies.test.mjs`: el grafo cubre los tickets del MVP, sin ciclos; el camino crítico es de 9; ningún ticket de la web depende de uno de la API; y las funciones puras.
- [x] Simulación: 63 tickets con cambios, 83 bloqueos que se sacan y 69 que se agregan.
- [x] `--apply` y una segunda simulación, que da 0 cambios. El camino crítico en GitHub es de 9.
  - **Incidente:** la primera corrida agregaba y sacaba los bloqueos ticket por ticket. GitHub rechazó #36 ← #39 con un 422 porque todavía existía #39 ← #36, y alcanzó a dejar un ciclo transitorio (#35 → #39 → #36 → #35): GitHub solo valida los ciclos directos.
  - **Corrección:**
    - el script aplica en tres pasadas: saca todos los bloqueos viejos, agrega los nuevos y después reescribe los cuerpos;
    - el cálculo del estado actual tolera un ciclo y lo informa.

    La segunda corrida terminó sin errores.
- [x] CONTRIBUTING (regla "bloquear solo por código"), nota en el plan base y CHANGELOG.
- [ ] Commit, push y PR, con OK.

## Fuera de alcance
- Crear specs o tickets nuevos.
- Implementar los fixtures, el núcleo de auth o el adaptador de Storage: los hacen #33, #39 y #34.
- Asignar personas a los carriles.
