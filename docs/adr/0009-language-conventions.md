# 9. Código en inglés, personas en español rioplatense

Fecha: 2026-11-28
Estado: Aceptada

## Contexto
`AGENTS.md` pedía el código, las tablas y las rutas en español. Pero el código se mezcla con librerías, mensajes de error, documentación y ejemplos que están en inglés: a mitad de un archivo quedaba `crearCache` al lado de `useQuery`, y no había una traducción fija de cada término (`sello`, `stamp`, `punto`). Al mismo tiempo, el equipo, los usuarios y la cátedra hablan español rioplatense.

## Opciones consideradas
1. Todo en español, incluido el código (lo que había).
2. Todo en inglés, incluida la documentación.
3. El código en inglés y lo que lee una persona en español, con un glosario que une los dos.

## Decisión
Lo que ejecuta la máquina va en inglés internacional neutro, y lo que lee una persona va en español rioplatense con voseo:
- **En inglés:** identificadores, archivos, carpetas, scripts, tablas, columnas, rutas, variables de entorno, códigos de error y eventos de log.
- **En español:** interfaz, comentarios, documentación, ramas, scope y descripción de los commits, PRs, issues y títulos de los tests.

`GLOSSARY.md` fija el nombre en inglés de cada término del dominio.

## Motivos
- Un solo idioma dentro del código evita mezclas y se lee igual que las librerías y sus errores.
- La documentación y la interfaz en español son lo que el equipo y los usuarios entienden sin esfuerzo.
- El glosario evita sinónimos: cada concepto tiene un solo nombre en cada idioma.
- Todavía no hay código, así que el cambio cuesta solo documentación.

## Consecuencias
- (+) Identificadores consistentes y búsquedas predecibles (`Merchant`, `merchants`, `/api/v1/merchants`).
- (+) El glosario es la fuente única para nombrar algo nuevo.
- (−) Hay que traducir mentalmente entre el dominio en español y el código en inglés; el glosario lo hace explícito.
- (−) Las skills con ejemplos de código en español se actualizan aparte (fase C del cambio de convenciones).
- Reemplaza la convención de idioma de `AGENTS.md` anterior a esta fecha. Los ADR 0001 a 0008 no se reescriben: sus identificadores en español quedan como registro histórico.

## Nota (2026-12-05)
El ADR 0013 hace una excepción: en la web, las carpetas de `app/` que forman la URL van en español (`app/verificar-email`, `app/comercios/[slug]`), porque la URL es texto que lee una persona. Los grupos de rutas, los componentes, los hooks y `lib/` siguen en inglés.
