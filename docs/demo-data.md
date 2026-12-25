# Datos de demo (seed)

Qué carga `npm run db:seed` (#104), con qué cuentas entrar y qué probar con cada una. Es el catálogo para quien revisa, prueba o presenta la demo.

> **Todo es ficticio.** Los comercios, las personas y las reseñas no existen. Las direcciones y las coordenadas sí son reales de Corrientes capital, para que el mapa y "Cerca tuyo" se vean bien. Los emails usan el dominio reservado `.invalid`, así que ningún mail llega a una casilla real.

Cómo se carga, qué variables necesita y qué borra: [docs/deployment.md › Seed](deployment.md#seed). El guion de la presentación: [docs/demo-script.md](demo-script.md). Decisiones y reglas verificadas: [docs/plans/104-demo-seed.md](plans/104-demo-seed.md).

## Cómo entrar

**Las contraseñas no están en el repo, a propósito.** Las elige quien corre el seed, una por entorno, y se pasan por un canal privado (gestor de contraseñas del equipo o mensaje directo), nunca por un issue, un PR ni el chat del grupo.

| Cuentas | Contraseña |
|---|---|
| Todas, salvo el admin (clientes, empleados y dueños) | La que se cargó como `DEMO_SEED_PASSWORD` |
| `admin@cartio-demo.invalid` | La que se cargó como `ADMIN_SEED_PASSWORD`, distinta de la anterior en una base remota |

En una base local, si no se define `ADMIN_SEED_PASSWORD`, el admin usa la de demo. Si no sabés la contraseña de un entorno, pedísela a quien corrió el seed; si se perdió, se vuelve a correr el seed con una nueva (borra lo cargado a mano).

| Entorno | Dónde | Base |
|---|---|---|
| Local | http://localhost:5173 | Docker, con `npm run db:seed` |
| Prueba | https://cartio-dev.vercel.app | `cartio-dev` (Supabase) |

El formato del email es siempre `<usuario>@cartio-demo.invalid`; las cuentas de los guiones llevan el nombre corto (`ana@`, `bruno@`, `carla@`, `admin@`) y el resto, `nombre.apellido@`.

> **Acceso rápido en un clic (#290):** cuando el entorno habilita `DEMO_MODE=true` en la API y `NEXT_PUBLIC_DEMO_MODE=true` en la web (apagados por defecto), se puede entrar sin contraseña con las cuentas `ana@`, `carla@` y `bruno@` desde `/demo`. El admin queda afuera a propósito (#368, RN-27): modera comercios y reseñas de todos, así que entra solo con su contraseña desde `/ingresar`.

## Cuentas para empezar

Las cuatro de los guiones de la demo:

| Email | Rol | Qué probar |
|---|---|---|
| `ana@cartio-demo.invalid` | Cliente | Clienta del guion. Tiene 9 sellos en Café Aurora (le falta 1 para el café de regalo) y ninguna visita hoy. |
| `bruno@cartio-demo.invalid` | Empleado | Empleado del guion: valida visitas y entrega canjes en Café Aurora y en Parrilla El Fogón. |
| `carla@cartio-demo.invalid` | Dueña | Dueña del guion: ve las métricas de Café Aurora. |
| `admin@cartio-demo.invalid` | Admin | Admin: modera reseñas, comercios y usuarios. |

## Roles

| Rol | Qué puede hacer | Cuántas |
|---|---|---|
| Cliente | Ver comercios y menús, sumar sellos, canjear, reseñar, denunciar reseñas, marcar favoritos y preguntarle al asistente | 25 |
| Empleado | En su comercio: usa el modo caja (confirma visitas con el QR del cliente, emite el QR del comercio y entrega canjes con el código); puede denunciar reseñas | 6 |
| Dueño | Lo del empleado, y además administra su comercio (menú, equipo, recompensas, horarios), anula visitas, responde reseñas y ve las métricas | 10 |
| Admin | Modera reseñas, comercios y usuarios; no es miembro de ningún comercio (RN-27) | 1 |

El detalle de permisos está en [docs/roles.md](roles.md). Un empleado o un dueño no puede ser cliente de su propio comercio (RN-08).

## Admin

| Nombre | Email | Notas |
|---|---|---|
| Laura Gómez | `admin@cartio-demo.invalid` | Admin: modera reseñas, comercios y usuarios. |

## Dueños

| Nombre | Email | Comercios | Notas |
|---|---|---|---|
| Carla Medina | `carla@cartio-demo.invalid` | Café Aurora<br>Mate y Medialuna<br>Pan Ñandé | Dueña del guion: ve las métricas de Café Aurora. |
| Diego Benítez | `diego.benitez@cartio-demo.invalid` | Parrilla El Fogón<br>Lomitería El Chamamé |  |
| Graciela Ojeda | `graciela.ojeda@cartio-demo.invalid` | La Cocina de Doña Chela<br>Frutos del Iberá Helados<br>Chipería Mbaracayá |  |
| Marcelo Gauna | `marcelo.gauna@cartio-demo.invalid` | Trattoria del Río<br>Pizzería Horno de Barro<br>Panadería Doña Rosa |  |
| Valeria Sosa | `valeria.sosa@cartio-demo.invalid` | Sushi Paraná<br>Tostado Café de Especialidad<br>Pastelería Lys |  |
| Héctor Fernández | `hector.fernandez@cartio-demo.invalid` | Bodegón El Surubí<br>Confitería La Perla<br>Heladería Tres Lunas<br>Panadería La Espiga Dorada |  |
| Agustina Vallejos | `agustina.vallejos@cartio-demo.invalid` | Casa Lapacho Brunch<br>Helados Yasí<br>Verde Wraps y Bowls |  |
| Ramiro Aguirre | `ramiro.aguirre@cartio-demo.invalid` | Café del Puerto<br>Heladería Costanera<br>Al Paso Pizza y Empanadas |  |
| Pablo Zalazar | `pablo.zalazar@cartio-demo.invalid` | Gelato Litoral<br>Heladería Pomelo<br>La Hamburguesería del Barrio |  |
| Nicolás Ramírez | `nicolas.ramirez@cartio-demo.invalid` | Burger Taragüí<br>Empanadas La Correntina<br>Panificadora El Molino |  |

## Empleados

| Nombre | Email | Trabaja en | Notas |
|---|---|---|---|
| Bruno Acosta | `bruno@cartio-demo.invalid` | Parrilla El Fogón<br>Café Aurora | Empleado del guion: valida visitas y entrega canjes en Café Aurora y en Parrilla El Fogón. |
| Lucas Romero | `lucas.romero@cartio-demo.invalid` | Parrilla El Fogón<br>Bodegón El Surubí<br>Lomitería El Chamamé |  |
| Sofía Maidana | `sofia.maidana@cartio-demo.invalid` | Trattoria del Río<br>Café Aurora |  |
| Martina Cabral | `martina.cabral@cartio-demo.invalid` | Confitería La Perla<br>Heladería Costanera |  |
| Joaquín Ledesma | `joaquin.ledesma@cartio-demo.invalid` | Burger Taragüí<br>Chipería Mbaracayá |  |
| Camila Duarte | `camila.duarte@cartio-demo.invalid` | Sushi Paraná<br>Pastelería Lys |  |

## Clientes

La actividad es cuántas visitas tienen y en cuántos comercios: **Alta** (muchas, en varios), **Media**, **Baja** o **Sin visitas** (cuenta nueva, para probar los estados vacíos).

| Nombre | Email | Actividad | Notas |
|---|---|---|---|
| Ana López | `ana@cartio-demo.invalid` | Alta | Clienta del guion. Tiene 9 sellos en Café Aurora (le falta 1 para el café de regalo) y ninguna visita hoy. |
| Tomás Escobar | `tomas.escobar@cartio-demo.invalid` | Alta |  |
| Micaela Fleitas | `micaela.fleitas@cartio-demo.invalid` | Alta |  |
| Federico Insaurralde | `federico.insaurralde@cartio-demo.invalid` | Media |  |
| Lucía Barrios | `lucia.barrios@cartio-demo.invalid` | Alta |  |
| Gonzalo Cáceres | `gonzalo.caceres@cartio-demo.invalid` | Media |  |
| Florencia Gómez | `florencia.gomez@cartio-demo.invalid` | Media |  |
| Matías Villalba | `matias.villalba@cartio-demo.invalid` | Media |  |
| Rocío Leiva | `rocio.leiva@cartio-demo.invalid` | Alta |  |
| Santiago Piris | `santiago.piris@cartio-demo.invalid` | Media |  |
| Julieta Encina | `julieta.encina@cartio-demo.invalid` | Media |  |
| Emiliano Cardozo | `emiliano.cardozo@cartio-demo.invalid` | Baja |  |
| Belén Quintana | `belen.quintana@cartio-demo.invalid` | Media |  |
| Facundo Ayala | `facundo.ayala@cartio-demo.invalid` | Alta |  |
| Milagros Báez | `milagros.baez@cartio-demo.invalid` | Media |  |
| Ignacio Sotelo | `ignacio.sotelo@cartio-demo.invalid` | Baja |  |
| Paula Galarza | `paula.galarza@cartio-demo.invalid` | Media |  |
| Ezequiel Monzón | `ezequiel.monzon@cartio-demo.invalid` | Media |  |
| Antonella Ríos | `antonella.rios@cartio-demo.invalid` | Alta |  |
| Maximiliano Duarte | `maximiliano.duarte@cartio-demo.invalid` | Baja |  |
| Victoria Almirón | `victoria.almiron@cartio-demo.invalid` | Media |  |
| Franco Meza | `franco.meza@cartio-demo.invalid` | Baja |  |
| Carolina Ruiz Díaz | `carolina.ruizdiaz@cartio-demo.invalid` | Media |  |
| Leandro Molina | `leandro.molina@cartio-demo.invalid` | Baja |  |
| Abril Toledo | `abril.toledo@cartio-demo.invalid` | Sin visitas | **Sin verificar el email (RN-22):** no puede sumar sellos ni reseñar. |

## Comercios

30 comercios, 6 por tipo. "Nuevo" (RN-14) son los que tienen menos de 3 reseñas, que en el seed son los recién sumados. Los de los guiones abren las 24 h, así "abierto ahora" funciona a cualquier hora.

| Comercio | Tipo | Dirección | Precio | Horario | Dueño | Empleados | Recompensa |
|---|---|---|---|---|---|---|---|
| Parrilla El Fogón ⭐ B | Restaurante | Junín 1290 | $$$ | 24 h | Diego Benítez | Bruno Acosta, Lucas Romero | Provoleta de regalo (6 sellos)<br>Asado de tira para uno (12 sellos) |
| La Cocina de Doña Chela | Restaurante | Catamarca 900 | $$ | Lu–Sa 11:30–15:30 y 20:00–23:30; Do 11:30–16:00 | Graciela Ojeda | — | Chipá guazú de regalo (8 sellos) |
| Trattoria del Río | Restaurante | San Juan 1150 | $$$ | Ma–Do 12:00–15:00 y 20:30–00:30 | Marcelo Gauna | Sofía Maidana | Postre de la casa (5 sellos) |
| Pizzería Horno de Barro | Restaurante | Belgrano 1400 | $$ | Lu–Do 19:30–01:00 | Marcelo Gauna | — | Fainá de regalo (4 sellos)<br>Muzzarella grande (10 sellos) |
| Sushi Paraná | Restaurante | Hipólito Yrigoyen 1500 | $$$$ | Ma–Do 20:00–00:30 | Valeria Sosa | Camila Duarte | Seis piezas de regalo (8 sellos) |
| Bodegón El Surubí | Restaurante | Av. Costanera General San Martín s/n | $$$ | Lu–Do 12:00–15:30 y 20:00–00:00 | Héctor Fernández | Lucas Romero | Mandioca frita de regalo (5 sellos) |
| Café Aurora ⭐ A | Cafetería | Junín 1180 | $$ | 24 h | Carla Medina | Bruno Acosta, Sofía Maidana | Café de regalo (10 sellos)<br>Medialuna con el café (4 sellos) |
| Tostado Café de Especialidad | Cafetería | Mendoza 850 | $$ | Lu–Sa 08:00–20:00; Do 09:00–13:00 | Valeria Sosa | — | Filtrado de regalo (8 sellos) |
| Confitería La Perla | Cafetería | 9 de Julio 1100 | $$ | Lu–Do 07:00–23:00 | Héctor Fernández | Martina Cabral | Café con leche de regalo (10 sellos) |
| Mate y Medialuna | Cafetería | San Martín 1300 | $ | Lu–Sa 07:00–12:30 y 16:00–21:00 | Carla Medina | — | Merienda de regalo (8 sellos) |
| Casa Lapacho Brunch | Cafetería | Carlos Pellegrini 1300 | $$$ | Ma–Do 09:00–18:00 | Agustina Vallejos | — | Jugo exprimido de regalo (6 sellos) |
| Café del Puerto | Cafetería | La Rioja 600 | $$ | Lu–Do 08:00–22:00 | Ramiro Aguirre | — | Café chico de regalo (10 sellos) |
| Heladería Costanera | Heladería | Fray José de la Quintana 600 | $$ | Lu–Do 13:00–01:00 | Ramiro Aguirre | Martina Cabral | Cucurucho de regalo (6 sellos)<br>Cuarto de kilo de regalo (10 sellos) |
| Helados Yasí | Heladería | Junín 1050 | $$ | Lu–Do 15:00–02:00 | Agustina Vallejos | — | Cucurucho doble de regalo (7 sellos) |
| Gelato Litoral | Heladería | Córdoba 1000 | $$$ | Ma–Do 14:00–00:00 | Pablo Zalazar | — | Copa de gelato (10 sellos) |
| Heladería Pomelo | Heladería | Santa Fe 1100 | $ | Lu–Do 14:30–00:30 | Pablo Zalazar | — | Palito de regalo (4 sellos) |
| Frutos del Iberá Helados 🆕 | Heladería | Av. Pedro Ferré 2100 | $$ | Lu–Do 14:00–23:30 | Graciela Ojeda | — | Cucurucho de regalo (6 sellos) |
| Heladería Tres Lunas | Heladería | Av. Chacabuco 1300 | $ | Lu–Do 15:00–00:00 | Héctor Fernández | — | Batido de regalo (8 sellos) |
| Lomitería El Chamamé | Comida rápida | Bolívar 1200 | $$ | Lu–Do 19:00–03:00 | Diego Benítez | Lucas Romero | Lomito completo de regalo (10 sellos) |
| Burger Taragüí | Comida rápida | Junín 1350 | $$ | Lu–Do 12:00–15:00 y 19:30–00:30 | Nicolás Ramírez | Joaquín Ledesma | Papas de regalo (5 sellos)<br>Doble smash de regalo (12 sellos) |
| Empanadas La Correntina | Comida rápida | San Lorenzo 1100 | $ | Lu–Sa 11:00–14:30 y 19:00–23:30 | Nicolás Ramírez | — | Media docena de regalo (10 sellos) |
| Al Paso Pizza y Empanadas | Comida rápida | Salta 1000 | $ | Lu–Sa 11:00–15:00 y 19:00–00:00 | Ramiro Aguirre | — | Empanada de regalo (5 sellos) |
| La Hamburguesería del Barrio 🆕 | Comida rápida | Av. Independencia 3500 | $$ | Ma–Do 19:00–00:30 | Pablo Zalazar | — | Gaseosa de regalo (4 sellos) |
| Verde Wraps y Bowls | Comida rápida | España 1200 | $$ | Lu–Sa 11:30–22:00 | Agustina Vallejos | — | Licuado de regalo (6 sellos) |
| Panadería La Espiga Dorada | Panadería | Plácido Martínez 1100 | $ | Lu–Sa 06:30–13:00 y 16:30–21:00; Do 07:00–12:30 | Héctor Fernández | — | Docena de facturas (10 sellos) |
| Chipería Mbaracayá | Panadería | Tucumán 700 | $ | Lu–Do 07:00–22:00 | Graciela Ojeda | Joaquín Ledesma | Medio kilo de chipá (8 sellos) |
| Panificadora El Molino | Panadería | Av. 3 de Abril 800 | $ | Lu–Sa 06:00–21:00 | Nicolás Ramírez | — | Media docena de miga (8 sellos) |
| Pastelería Lys | Panadería | Av. Maipú 1500 | $$$ | Ma–Do 08:00–20:30 | Valeria Sosa | Camila Duarte | Croissant de regalo (6 sellos) |
| Panadería Doña Rosa | Panadería | Av. Artigas 1300 | $ | Lu–Sa 06:30–12:30 y 17:00–21:00 | Marcelo Gauna | — | Pastafrola de regalo (12 sellos) |
| Pan Ñandé 🆕 | Panadería | Av. Teniente Ibáñez 1000 | $$ | Ma–Do 08:00–14:00 | Carla Medina | — | Hogaza de regalo (10 sellos) |

⭐ A y B son los comercios del guion (Café Aurora y Parrilla El Fogón). 🆕 son los "Nuevo".

## Lugares (`places`)

12 zonas y puntos de referencia reales de Corrientes capital para las búsquedas del asistente por zona (`#325`), cargados desde `apps/api/src/db/seed/catalog/places.ts`:

| Lugar | Slug | Alias | Radio |
|---|---|---|---|
| Costanera Norte | `costanera-norte` | `costanera`, `av costanera`, `costanera general san martín` | 900 m |
| Costanera Sur | `costanera-sur` | `playa arazaty`, `arazaty`, `juan pablo ii` | 1.000 m |
| Peatonal Junín | `peatonal-junin` | `junín`, `junin`, `la peatonal` | 500 m |
| Centro | `centro` | `microcentro`, `zona centro`, `casco céntrico` | 900 m |
| Plaza 25 de Mayo | `plaza-25-de-mayo` | `25 de mayo`, `plaza principal` | 450 m |
| Plaza Cabral | `plaza-cabral` | `cabral`, `plaza juan bautista cabral` | 400 m |
| Parque Cambá Cuá | `parque-camba-cua` | `parque camba cua`, `cambá cuá` | 600 m |
| Barrio Cambá Cuá | `barrio-camba-cua` | `camba cua`, `b° cambá cuá` | 750 m |
| Puente General Belgrano | `puente-general-belgrano` | `el puente`, `bajada del puente`, `puente chaco corrientes` | 800 m |
| Barrio Libertad | `barrio-libertad` | `libertad`, `puerto`, `zona puerto` | 750 m |
| Barrio San Benito | `barrio-san-benito` | `san benito`, `teniente ibáñez`, `av teniente ibañez` | 900 m |
| Terminal de Ómnibus | `terminal-de-omnibus` | `la terminal`, `terminal`, `av maipú` | 1.200 m |

> Coordenadas obtenidas de [OpenStreetMap](https://www.openstreetmap.org/copyright) (`© Colaboradores de OpenStreetMap`), disponibles bajo licencia [ODbL](https://opendatacommons.org/licenses/odbl/).

## Qué probar y con quién

**Estado de las pantallas (2026-12-14):** la web tiene el listado y la ficha de comercios, "Sumar sello" (`/escanear` y `/mi-qr`), "Mis sellos", los canjes, las reseñas, los favoritos, el perfil, el Modo caja (`/caja`), el asistente (`/asistente`) y el panel del dueño (`/panel`: perfil y horarios, menú, programa de sellos, empleados y anulación de visitas). **Todavía no tiene pantalla** el panel de administración, ni las métricas y las respuestas a reseñas del dueño: se prueban por la API, en `/api/docs` con la API corriendo.

| Quiero probar… | Entrar como | Dónde | En la web hoy |
|---|---|---|---|
| Sumar sellos y ver el cartón | Ana | `/mis-sellos`, `/mi-qr` y `/escanear` | Sí |
| Pedir un canje del café (le falta 1 sello: suma 1 y completa los 10) | Ana | `/mis-sellos` y `/canjes/…` | Sí |
| Entregar ese canje y validar visitas | Bruno | Modo caja de Café Aurora o Parrilla El Fogón | Sí |
| Que no se pueda sumar dos veces el mismo día (RN-02) | Bruno confirma dos veces la visita de Ana | Modo caja | Sí |
| Menú, equipo y anulación de visitas de un comercio | Carla | Panel de Café Aurora | Sí |
| Métricas de un comercio | Carla | Panel de Café Aurora | Solo API |
| Reseñas con fotos, y escribir o editar la propia | Cualquier cliente | Ficha de Café Aurora, `/resenas/nueva` y `/perfil/resenas` | Sí |
| Responder reseñas | Carla | Café Aurora | Solo API |
| Moderar denuncias de reseñas (hay 14: abiertas, aceptadas y rechazadas) | Laura (admin) | Panel de administración | Solo API |
| Denunciar una reseña | Un cliente verificado | Ficha de un comercio | Sí |
| "Cerca tuyo" | Cualquiera, con la ubicación en Junín 1250 | Listado: Parrilla El Fogón (43 m) y Café Aurora (87 m) salen primero | Sí |
| Un comercio "Nuevo" | Sin sesión | Frutos del Iberá, La Hamburguesería del Barrio y Pan Ñandé | Sí |
| Una cuenta sin verificar (RN-22) | Abril Toledo | No puede sumar sellos ni reseñar | Sí |
| Estados vacíos | Un cliente "Sin visitas" | Mis sellos, reseñas y favoritos | Sí |
| El asistente de IA | Cualquier cliente | "¿Dónde se come el mejor asado?": responde con Parrilla El Fogón | Solo API |

## Qué hay cargado

Cifras de una corrida real; varían un poco con el día en que corre el seed.

| Dato | Cantidad |
|---|---|
| Comercios | 30 (6 por tipo) |
| Personas | 42: 1 admin, 10 dueños, 6 empleados y 25 clientes |
| Platos | 280, con precios de 2026 y fotos en la mayoría |
| Recompensas | 35 |
| Visitas con su sello | ~1.070 en los últimos ~200 días |
| Canjes | ~50: entregados, vencidos y cancelados, ninguno pendiente |
| Reseñas | ~390, con subpuntajes, platos, etiquetas y ~80 fotos; algunas editadas, ocultas o borradas |
| Respuestas del dueño | ~85 |
| Denuncias | 14 |
| Favoritos | ~120 |
| Lugares | 12 |
| Imágenes | ~390 en el bucket `images` |

Las fechas son **relativas al día en que corre el seed**: volver a correrlo rejuvenece la demo. Los ids son fijos, así que un enlace a un comercio o a un plato sigue valiendo después de recargar.

## Cuándo se actualiza este documento

Las tablas se escribieron a partir de `apps/api/src/db/seed/catalog/`. Un test (`demo-data-doc.test.ts`) falla si en el catálogo hay un email, un comercio, una dirección o un lugar (`places`) que no aparece acá: si agregás o cambiás uno, actualizá este documento en el mismo cambio.

Las fotos son de Unsplash y los avatares de DiceBear (CC0); el autor de cada foto está en `apps/api/src/db/seed/assets/CREDITS.md`.
