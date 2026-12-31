# Reglas de negocio

Cada regla tiene un ID que se cita en el código (`// RN-02`) y en el nombre de su test (`rn02 rechaza la segunda visita del día`). Los términos en **negrita** están en [GLOSSARY.md](../GLOSSARY.md).

Los IDs no se renumeran: una regla nueva toma el primer número libre de su sección.

## Visitas y sellos

### RN-01 — Solo el servidor suma sellos
Un sello existe solo si la API registra una visita válida, por uno de los dos caminos:
- el empleado escanea el **QR del cliente**;
- el cliente escanea el **QR del comercio** en el **Modo caja**.

El celular nunca suma sellos por su cuenta.
- Origen: decisión del equipo (fidelización no falsificable)
- Se aplica en: `stamps.service.ts`

### RN-02 — Una visita por día por comercio
Un cliente suma como máximo una visita, y por lo tanto un sello, por día de negocio en cada comercio (RN-40). Un segundo intento el mismo día responde 409. Una **Visita anulada** sigue ocupando su día (RN-25).
- La caja ve "Este cliente ya sumó el sello de hoy".
- El cliente ve "Ya sumaste el sello de hoy".
- Origen: decisión del equipo
- Se aplica en: restricción `uq_visits_customer_merchant_business_date` de `visits` y en `stamps.service.ts`

### RN-03 — Tokens de QR de un solo uso
Los tokens del QR del cliente y del QR del comercio los firma el servidor, vencen a los 60 s y se usan una sola vez. Las dos pantallas piden un token nuevo cada 30 s, así el QR visible siempre tiene margen. Un token vencido o usado se rechaza.
- Se aplica en: `stamps.service.ts` (tabla `qr_tokens`)

### RN-04 — Geocerca del QR del comercio
Para sumar un sello escaneando el QR del comercio:
- **Distancia:** el cliente tiene que estar a **150 m o menos** de la ubicación del comercio.
- **Precisión:** se rechaza si el celular informa una precisión peor que 100 m, con el mensaje "Activá la ubicación precisa".
- **Sin ubicación:** se ofrece el QR del cliente.
- **Privacidad:** la ubicación del cliente no se guarda ni se escribe en los logs.

### RN-05 — Un sello por visita, sin importar el monto
Cada visita válida suma exactamente un sello, independientemente de lo que se gastó.
- Origen: decisión del equipo (2026-11-27)

### RN-06 — Vencimiento de los sellos
Los sellos vencen a los **180 días** de obtenidos.
- **Configuración:** el dueño puede cambiar el plazo de su comercio entre 30 y 365 días (`stamp_programs.expiration_days`).
- **Sin efecto retroactivo:** el cambio vale solo para los sellos nuevos; cada sello guarda su vencimiento al crearse.
- **Saldo:** el saldo cuenta los sellos que no están canjeados, no vencieron y no pertenecen a una visita anulada.
- **Por vencer:** el asistente usa este mismo saldo (`#334`) y cuenta como "por vencer" lo que vence dentro de los próximos 30 días (1 a 60 si el cliente lo pide).

### RN-08 — Nadie opera en su propio comercio como cliente
Un **Miembro del comercio** (dueño o empleado) no puede sumar sellos, pedir canjes ni reseñar en el comercio donde es miembro. Tampoco puede confirmar su propia visita ni entregarse un canje. En otros comercios es un cliente más.

Si alguien pasa a ser miembro de un comercio donde ya tenía actividad como cliente:
- conserva sus sellos, pero no puede canjearlos mientras sea miembro;
- sus canjes pendientes en ese comercio se cancelan;
- sus reseñas siguen publicadas.
- Se aplica en: el servicio, contra `merchant_members`; los CHECK `ck_visits_staff_not_customer` y `ck_redemptions_delivered_by_not_customer` cubren el caso de la misma persona.

### RN-25 — Anulación de visitas
El dueño puede anular una visita de su comercio dentro de las **24 h** siguientes a registrarla, con un motivo.
- **Sello ya canjeado:** no se puede anular si su sello ya se usó en un canje entregado. La anulación bloquea el sello (`FOR UPDATE`) y vuelve a comprobar que no esté consumido, así no compite con una entrega simultánea.
- **Saldo y reseñas:** al anularla, su sello sale del saldo y la visita deja de habilitar una reseña nueva.
- **Si ya tenía una reseña,** la reseña **no se oculta sola**. Queda marcada para que la revise el administrador, con una **Denuncia** automática a nombre del dueño y el motivo de la anulación (RN-16). Si el dueño ya tenía una denuncia abierta sobre esa reseña, se usa esa. El admin decide si la oculta o si la deja publicada. Así la anulación no sirve para censurar reseñas.
- **Historial:** la visita anulada queda en el historial y **sigue ocupando el día** (RN-02). No se puede "anular y volver a sumar".

## Canjes

### RN-07 — Canje en dos pasos
1. **Pedido.** El cliente pide el canje de una recompensa y se crea un canje pendiente con:
   - un **Código de canje** de 6 dígitos;
   - el costo en sellos que tenía la recompensa en ese momento;
   - un vencimiento a los 15 min.
2. **Saldo.** Para pedir, el saldo tiene que alcanzar. Los sellos se descuentan recién al entregar.
3. **Uno por comercio.** El cliente puede tener **un solo canje pendiente por comercio**. Antes de crear uno nuevo, en la misma transacción, se marcan como vencidos los pendientes de ese cliente en ese comercio que ya pasaron su vencimiento. Así un canje vencido que nadie leyó no bloquea el pedido.
4. **Entrega.** El empleado **ingresa** el código de 6 dígitos que le muestra el cliente. La lista de pendientes del **Modo caja** sirve solo para consultar.
5. **Una sola transición.** El paso de pendiente a entregado, cancelado o vencido es atómico (`UPDATE ... WHERE status = 'pending'`). Si dos empleados entregan el mismo código, o el cliente cancela mientras se entrega, el segundo intento responde 409.
6. **Saldo al entregar.** Al entregar se vuelve a validar el saldo. Si ya no alcanza, porque venció un sello o se anuló una visita, el canje queda vencido (ese cambio se confirma) y se responde 409.
7. **Cancelación.** El cliente puede cancelar su canje pendiente.
8. **Vencimiento.** Un canje pendiente vence solo a los 15 min. El vencimiento se aplica cada vez que se lee o se escribe un canje; no hay proceso en segundo plano.

### RN-09 — Se descuentan los sellos que vencen antes
Al entregar un canje se marcan como usados los N sellos válidos del cliente en ese comercio que **vencen antes** (N = el costo guardado en el canje). Se bloquean dentro de la transacción para que dos entregas simultáneas no usen los mismos.

### RN-26 — Recompensas
- **Qué es.** Una recompensa es **un producto del menú del comercio, cantidad 1**, que se regala a cambio de una cantidad de sellos (entre 1 y 50). Por ejemplo, un café por 10 sellos.
- **Varias por comercio.** Un comercio puede tener varias recompensas.
- **Cambio de costo.** Vale solo para los canjes que se pidan después.
- **Desactivación.** Desactivar una recompensa no cancela los canjes pendientes.
- **Producto archivado.** Si el producto se archiva, la recompensa se desactiva sola.

## Estados

```
Visita:  registrada → anulada                     (RN-25)
Canje:   pendiente → entregado                     (RN-07)
         pendiente → vencido                       (a los 15 min, o al entregar sin saldo)
         pendiente → cancelado                     (por el cliente, al pasar a ser miembro del comercio [RN-08], por la baja del cliente [RN-23] o por la desactivación del comercio [RN-24])
Reseña:  publicada → oculta                        (moderación, RN-16)
         oculta    → publicada                     (el admin la restaura, salvo que su visita esté anulada, RN-16)
         publicada | oculta → borrada              (por su autor, RN-13, o por su baja, RN-23; no se restaura)
Denuncia: abierta → aceptada | rechazada           (RN-16)
Comercio: activo ⇄ desactivado                     (RN-24)
Usuario:  activo → dado de baja                    (RN-23, irreversible)
```

## Reseñas

### RN-10 — Solo con visita verificada
Toda reseña se crea sobre una visita registrada, no anulada, del mismo cliente en el mismo comercio. Sin visita, la API rechaza la reseña.
- **Contenido obligatorio:**
  - la puntuación general (1 a 5);
  - **al menos un producto** con su puntaje (1 a 5): del menú del comercio (incluidos los agotados y excluidos los archivados) o con nombre personalizado si no figura en el menú;
  - un texto de **80 a 2000 caracteres**.
- **Visita anulada después:** si la visita se anula después de reseñarla, la reseña sigue existiendo y pasa por moderación (RN-25).

### RN-11 — Una reseña por visita
Una visita admite una sola reseña (`reviews.visit_id` es único). Si el autor la borra, esa visita no habilita otra.

### RN-12 — Ventana de 7 días
Una visita se puede reseñar durante los **7 × 24 h** siguientes a su registro.

### RN-13 — Edición por 48 horas y borrado
- **Edición.** El autor puede editar su reseña durante las 48 h siguientes a publicarla. Puede cambiar todo menos la visita. Al editar se recalculan la **Puntuación** y la búsqueda del asistente.
- **Reseña oculta.** No se puede editar.
- **Borrado.** El autor puede borrar su reseña en cualquier momento. Es un borrado lógico: deja de verse y de contar para la **Puntuación**.

### RN-14 — Puntuación visible desde 3 reseñas
La **Puntuación** es un promedio simple sobre las reseñas publicadas (no ocultas ni borradas):
- **de un comercio:** el promedio de la puntuación general de sus reseñas;
- **de un producto:** el promedio del puntaje que ese producto recibió dentro de las reseñas (`review_menu_items.score`).

Se muestra desde 3 reseñas; antes figura como "**Nuevo**".
- En el panel privado de analítica del dueño (`HU-19`), los promedios del período filtrado y el desempeño de productos pueden mostrarse desde 1 reseña publicada como señal interna de diagnóstico, mientras que la **Puntuación acumulada** y toda vista pública mantienen el mínimo de 3 reseñas.
- **Datos.** El sistema guarda siempre la suma y la cantidad. "Nuevo" es solo cómo se muestra.
- **Filtro.** El filtro "≥ N estrellas" usa la Puntuación y deja afuera a los "Nuevo".
- **Mantenimiento.** Lo actualiza el servicio cada vez que una reseña se publica, se edita, se borra, se oculta o se restaura.

### RN-15 — Puntaje ajustado para comparar
Para ordenar listados y para que el asistente elija "el mejor" se usa el **Puntaje ajustado** (promedio bayesiano):

puntaje = v/(v+m)·R + m/(v+m)·C

- R es la Puntuación del ítem (RN-14) y v su cantidad de reseñas publicadas: las del comercio, o las que incluyen al producto.
- m = 5.
- C es el promedio de todas las reseñas publicadas. Se calcula **por separado** para comercios y para productos.
- Los "Nuevo" también entran en el orden con este puntaje.
- **En la búsqueda del asistente** sin preferencias explícitas manda la relevancia híbrida y el ranking multicriterio del servidor (`#275`, `#332`: relevancia, Puntaje ajustado, aspectos, cercanía, precio, popularidad y novedad); el Puntaje ajustado desempata entre candidatos equivalentes y "El mejor" sigue ordenando directamente por este puntaje entre los candidatos relevantes.
- **Excepción editorial de portada (`GET /api/v1/merchants/category-leaders`):** las vitrinas públicas de portada usan un ordenamiento editorial determinístico documentado:
  - **Líder abierto por categoría (`leaders`):** agrupa comercios activos abiertos ahora (`RN-24`, `RN-40`, `RN-41`) por tipo (`merchant_types`) y prioriza promedio positivo visible (`≥ 3,5` con `≥ 3` reseñas, luego positivo con `< 3` reseñas, luego el resto), Puntuación redondeada a 1 decimal (`RN-14`), cantidad de reseñas publicadas, reseñas positivas (`overall ≥ 4`, publicadas y no borradas), personal (`role = 'staff'`), sellos activos vigentes (`RN-06`), canjes pendientes vigentes (`RN-07`), antigüedad (`created_at` ascendente) e `id` ascendente.
  - **Podio de sellos canjeados (`stampsPodium`):** la API lo sigue devolviendo, aunque la portada dejó de mostrarlo (`#446`). Son hasta 3 comercios activos con al menos un sello efectivamente canjeado y no anulado (`redemption_id IS NOT NULL AND voided_at IS NULL`), ordenados por el mismo criterio de reseñas positivas, Puntuación, cantidad de reseñas, reseñas positivas, sellos canjeados, antigüedad e `id`. Ningún conteo interno de desempate se expone en el JSON público.

### RN-16 — Denuncias y moderación
- **Quién denuncia.** Un cliente, empleado o dueño con el email verificado, incluido el dueño sobre reseñas de su propio comercio. El admin no denuncia: modera. Una denuncia por persona y reseña, con un motivo. La anulación de una visita con reseña crea una denuncia automática (RN-25).
- **Pantalla del admin.** El admin ve las denuncias abiertas:
  - **Aceptar** oculta la reseña y sus fotos.
  - **Rechazar** la deja como está.
  - En los dos casos, se resuelven a la vez todas las denuncias abiertas de esa reseña.
- **Sin denuncia.** El admin también puede ocultar o restaurar una reseña sin que haya una denuncia. **No se puede restaurar** una reseña cuya visita está anulada, ni una borrada.
- **Qué ve el autor.** Sigue viendo su reseña, marcada como "oculta por moderación". No se mandan mails de aviso.
- **Puntuación.** Una reseña oculta no cuenta para la Puntuación ni para el asistente.
- **Respuestas.** Las respuestas del dueño no se pueden denunciar.

### RN-17 — Fotos de reseñas
- **Cantidad y formato.** Una reseña puede tener hasta **3 fotos**, en JPG, PNG o WebP.
- **Tamaño.** El celular las reduce a 1280 px de lado mayor antes de subirlas, con un máximo de 2 MB cada una.
- **Subida:** la API firma la subida solo para el autor de una reseña propia y valida en el servidor el tipo y el tamaño. No confía en el recorte del celular. La base guarda la ruta del objeto que la API firmó, nunca una URL enviada por el cliente.
- **Ocultamiento y borrado:**
  - si la reseña se oculta, sus fotos dejan de verse en la app;
  - si se borra (por su autor o por la baja), también se borran los archivos del bucket. Como el bucket es de lectura pública, es la única forma de que dejen de ser accesibles por su enlace.

### RN-18 — Respuestas del dueño
El dueño puede tener una respuesta por cada reseña publicada de su comercio, de hasta 1000 caracteres. Puede editarla o borrarla sin plazo, y después de borrarla puede volver a responder. Si la reseña se oculta o se borra, la respuesta deja de verse con ella. Los empleados no responden.

## Comercios y usuarios

### RN-20 — Alta de comercios por el administrador
Los comercios los da de alta un administrador; no hay autoregistro de comercios.
- **Datos obligatorios:** nombre, tipo, dirección, ubicación, **Rango de precio** y al menos un horario.
- **Programa de sellos.** Se crea en la misma operación, con 180 días de vencimiento.
- **Publicación.** El comercio queda publicado al crearse.
- **Dueño con cuenta.** El admin indica el email del dueño. Si ya tiene cuenta, recibe la membresía de dueño.
- **Dueño sin cuenta.** Se crea la cuenta con una contraseña aleatoria que nadie conoce, y se le manda un mail para que defina la suya (el mismo mecanismo que la recuperación de contraseña, con vencimiento a las 24 h).
- **Verificación.** Definir la contraseña con ese enlace **verifica el email**. Un dueño con cuenta sin verificar recibe el mismo enlace.
- **Un solo dueño.** Cada comercio tiene un solo dueño. Solo el admin puede transferir el comercio a otro usuario. El nuevo dueño nunca puede ser un administrador (RN-27).

### RN-21 — Empleados agregados por el dueño
El dueño **agrega** como empleado a una persona que ya tiene cuenta con el email verificado, buscándola por su email. No hay invitaciones pendientes.
- Una persona puede ser empleada de varios comercios. Un administrador nunca puede ser empleado (RN-27).
- Quitar a un empleado le saca el acceso en su siguiente pedido.
- La búsqueda por email responde "No hay una cuenta verificada con ese email" si no encuentra a nadie. Es una excepción deliberada a no revelar qué emails existen, acotada por un límite de búsquedas (RNF-08).
- El dueño ve de sus empleados el nombre y el email que él mismo ingresó.

### RN-22 — Email verificado
- **Plazos.** El enlace de verificación vence a las **24 h** y se puede reenviar hasta 3 veces por hora. El de recuperación de contraseña vence a **1 h**.
- **Sin verificar**, un usuario solo puede navegar, editar su perfil, marcar **Favoritos**, ver y cerrar sus sesiones (HU-30) y darse de baja. No puede sumar sellos, canjear, reseñar, denunciar ni usar el asistente.
- **El registro no pide contraseña (#434).** Pide nombre, email y términos. La cuenta nace sin contraseña conocida (el hash de un secreto aleatorio), así nadie puede ocupar un email ajeno, y la persona la elige desde el enlace del mail.
- **Al verificar el email desde el enlace de registro**, la persona elige su contraseña. En una sola operación se consume el enlace, se verifica la cuenta, se guarda el nuevo hash y se cierran todas las sesiones previas. Los access tokens emitidos antes de verificar también dejan de servir. La web inicia sesión sola con la contraseña elegida.
- **Reenvío público.** El reenvío del enlace se pide por email, sin sesión, y responde igual exista o no la cuenta. Registrarse de nuevo con un email sin verificar también reenvía el enlace, dentro del mismo cupo (3 por hora por email). Las cuentas sin verificar que ya tenían contraseña siguen funcionando.
- **Recuperar la contraseña también verifica** una cuenta sin verificar: abrir ese enlace prueba que el email es de la persona.
- **Aviso de cambio (#433).** Cuando la contraseña cambia con el enlace de recuperación, se manda un mail con la fecha (hora de Argentina), el dispositivo y el alcance del cierre de sesiones. Sale después de confirmar el cambio y solo si se confirmó. Pasa por encima del tope diario de 150 mails, pero no del tope duro de 190 (RNF-08).
- **Email fijo.** El email no se puede cambiar en el MVP.

### RN-23 — Baja del usuario
El usuario puede darse de baja desde su perfil, confirmando con su contraseña. Es **irreversible**.
- **Efectos de la baja:**
  - se cierran todas sus sesiones, y la API rechaza el access token vigente desde ese momento;
  - se borra el dato del navegador guardado en sus sesiones;
  - su email y su nombre se reemplazan por datos anónimos, y la contraseña queda invalidada;
  - pierde sus sellos;
  - se cancelan sus canjes pendientes;
  - se borran sus favoritos, sus consultas al asistente y su memoria del asistente (RN-43);
  - si es empleado, pierde sus membresías.
- **Reseñas.** Al pedir la baja, el usuario elige:
  - **conservarlas:** siguen publicadas, firmadas como "Usuario dado de baja";
  - **borrarlas:** borrado lógico, con borrado de sus fotos del bucket.

  Si las conserva, es una seudonimización: el texto puede tener datos personales, y la pantalla de baja lo avisa.
- **Dueños.** Un dueño no puede darse de baja hasta que el admin transfiera su comercio.
- **Sin suspensión.** El admin no suspende cuentas en el MVP.

### RN-24 — Comercio desactivado
Solo el admin desactiva o reactiva un comercio. Mientras está desactivado:
- no aparece en el listado, el mapa, la ficha, el asistente ni en los favoritos (la relación se conserva y vuelve a aparecer al reactivarlo);
- sus clientes siguen viendo su cartón, pero no pueden sumar sellos ni canjear;
- sus canjes pendientes se cancelan;
- sus miembros no entran a su panel ni a su **Modo caja**.

- **Visitas previas:** las visitas de los 7 días anteriores a la desactivación no se pueden reseñar mientras dure.
- **Al reactivarlo,** vuelve la operación. Los canjes cancelados no se restituyen, y los sellos siguieron venciendo durante la desactivación.

### RN-27 — Roles excluyentes
Un usuario es **Cliente** o **Administrador**, nunca las dos cosas. El administrador modera y da de alta comercios, pero no suma sellos, no canjea, no reseña, no denuncia ni usa el asistente. **Tampoco puede ser dueño ni empleado** de un comercio: el alta, la transferencia y la búsqueda de empleados rechazan a un administrador. Un cliente puede ser, además, dueño o empleado de comercios. El administrador tampoco tiene acceso rápido de demo: entra solo con su contraseña (#368).

### RN-46 — Cambiar la contraseña con la sesión iniciada
Un Usuario con sesión cambia su contraseña desde `/perfil/seguridad` (`#435`, `HU-31`):
- **Quién:** cualquier Usuario activo con sesión, de cualquier rol y con el email verificado o no.
- **Qué pide:** la contraseña actual, una nueva de 10 caracteres o más y distinta de la actual, y la opción "Cerrar sesión en los otros dispositivos", marcada por defecto.
- **Efectos, en una sola transacción:** cambia el hash, anula los enlaces de recuperación pendientes y, si se eligió, revoca las otras sesiones (`RN-22`). La sesión desde la que se cambia sigue abierta. Si la contraseña cambió entre la verificación y la transacción, o la sesión actual se cerró mientras tanto, no cambia nada.
- **Aviso:** después de confirmar, se manda `password_changed` con la fecha en horario de Argentina (`RN-40`), el dispositivo y si se cerraron las otras sesiones. Un fallo del mail no deshace el cambio.
- **Límite (`RNF-08`):** 5 intentos cada 15 minutos por Usuario; cada intento cuenta, salga bien o mal.
- **Cuentas de demo:** con `DEMO_MODE`, las tres cuentas del acceso rápido no pueden cambiar la contraseña (`403 demo_account_locked`); `GET /me` las marca con `sharedAccount: true` para que la web oculte el formulario.

### RN-47 — Destacados de la portada
Los **Destacados** son hasta 10 **Comercios** y hasta 10 **Productos** (`GET /api/v1/home/highlights`, `#445`, `HU-32`):
- **Quiénes entran:** comercios activos (`RN-24`) y productos disponibles y sin archivar. Un comercio cerrado también entra, con su estado "abierto ahora" (`RN-41`).
- **Orden:** primero los que tienen Puntuación visible (`RN-14`), por Puntaje ajustado (`RN-15`). Los "Nuevo" van después, por el mismo puntaje, y solo completan la lista si faltan. Los empates se ordenan por `id`.
- **Tope:** un comercio aporta 2 productos como máximo, así que con pocos comercios la lista puede traer menos de 10.

## Asistente de IA

### RN-30 — Solo datos del sistema
El asistente responde únicamente con comercios, productos y reseñas que existen en la base, citando cada uno. Si no hay datos, lo dice. El texto de las reseñas se trata como dato, nunca como instrucción.
- "**El mejor**" es el de mayor **Puntaje ajustado** (RN-15) entre los resultados relevantes de la búsqueda: un plato bien puntuado pero sin relación con lo pedido no entra. El orden pedido (más barato, más caro, mejor puntuado) lo define la especificación de búsqueda de la pregunta; si la especificación no es válida, se usa una expresión sobre la pregunta solo para "el mejor".
- **Comprensión de la consulta y especificación de búsqueda (#276, #331, #332):** la primera llamada al modelo recibe un prompt dinámico armado desde `AgentVocabulary` (`#325`, delimitado como dato en `<catalog_vocabulary>`) y devuelve una especificación estructurada (`AssistantQuerySpec`: intención, palabras clave, entidades, restricciones duras, negaciones/exclusiones, preferencias blandas, orden y eventual ambigüedad/repregunta). El servidor valida descartando campos resueltos por servidor que no puede emitir el LLM (`resolvedId`, `placeId`, `merchantIds`) y tolerando `null` (`null` → ausente), descarta valores fuera del vocabulario registrándolo en `assistant.query_spec_dropped_values` (sin texto libre, `RN-42`) y sin inventar filtros, aplica normalización determinista (sinónimos locales: el catálogo base más la tabla `search_synonyms`, que gana si repite un término, en singular o plural (#360), montos informales en ARS como `lucas`/`mil`/`k`/`gamba` y momentos relativos que luego el servidor resuelve en `BUSINESS_TZ` por `RN-40`) y vincula entidades activas en PostgreSQL con `pg_trgm` y `f_unaccent`. Al ejecutar herramientas de búsqueda (`#332`), `search_dishes` aplica en SQL dieta, categorías, precio, lugar/cercanía y exclusiones (`excludeDietaryTags`, `excludeCategories`, `excludeTerms`, `excludeTypes`, `excludeMerchantIds`), mientras `search_merchants` filtra en SQL catálogo, lugar/cercanía y `excludeTypes`/`excludeMerchantIds` y cruza los criterios agregados de `insights` (`minAspectScore`, `occasion`, `mealTime`, `serviceMode`, `maxWaitTime`, `maxSpendPerPersonCents`, `hasReward`, `dietaryTags`) desde `merchant_insights_for_redaction`; si un `placeSlug` no existe, falla cerrado sin resultados. Si el plan no trae palabras clave ni entidades pero sí filtros o exclusiones concretos, `search_dishes` y `search_merchants` buscan solo por esos filtros, sin la pregunta ni su resumen como texto (#360): la búsqueda por palabras exigiría esas palabras ("que acepte transferencia") y no devolvería nada. Los datos siguen saliendo únicamente de las herramientas.
- **Qué devuelven las herramientas:** solo comercios activos, productos no archivados y reseñas publicadas y no borradas. De cada reseña va solo el texto y los puntajes, sin datos del autor (ni nombre, ni ids de usuario, ni email).
- **Validación (#277):** el servidor comprueba, recomendación por recomendación, que el comercio, el producto y las reseñas citados hayan salido de las herramientas, y que no se repitan. La que cita algo que no existe, de otro comercio o repetido se **descarta sola** y las válidas quedan; si no queda ninguna, el asistente se abstiene. El descarte parcial solo queda registrado en el log (`assistant.invalid_citations`); no se le avisa al usuario.
- **Motivos y criterios (#277, #332):** el modelo elige hasta 3 `reasons` de una lista cerrada de 17 códigos (`price`, `score`, `reviews`, `open_now`, `distance`, `match`, `dietary`, `ambience`, `service`, `speed`, `value`, `portions`, `family`, `work`, `reward`, `popular`, `new`) y no escribe números. El servidor solo muestra hasta 4 `highlights` con datos o `signals` verificados detrás (un comercio "Nuevo" no muestra el puntaje, `RN-15`; en platos, `dietary` se valida solo contra sus propias etiquetas; `ambience`/`service`/`value` exigen promedio `>= 4,0` con `>= 3` reseñas publicadas; `speed` exige espera `under_10` o `from_10_to_20` con `>= 3` reseñas; `popular` exige `>= 5` reseñas en 90 días; `portions`/`family`/`work` salen de `verifiedTags`); la excepción es `match`, que ya resolvió la búsqueda. El resumen de criterios informa únicamente los filtros y ordenamientos que la especificación aplicó de verdad según el destino (`dish`, `merchant`, `reward`, `compare`, `reviews` o `merchant_info`). Ninguno lleva texto del modelo.
- **Contexto y repreguntas (#278, #333):** el historial corto que manda la web y las opciones de una repregunta son entradas no confiables: los ids se vuelven a validar contra la base y las opciones son valores cerrados. Los nombres de comercios o zonas que se ofrecen como opción salen de la base, nunca del modelo (ver RN-31).
- **Ambigüedad confirmada por el servidor (#333):** el modelo propone la ambigüedad y el servidor la confirma; solo bloquea la búsqueda lo que puede verificar, en este orden: nombre de comercio o plato con varios candidatos, monto dudoso (por ejemplo "menos de 10" contra 10 y 10.000 pesos), cercanía sin ubicación (se ofrecen hasta 3 zonas del catálogo), restricciones en conflicto (barato y caro, mínimo mayor que máximo), referencia sin contexto previo y pedido vago sin ningún filtro concreto. Con un filtro concreto o con historial hay una interpretación razonable y se responde sin repreguntar.
- **Pregunta libre validada (#333):** el modelo puede escribir el texto de la repregunta, pero solo se muestra si pasa el filtro de salida: de 8 a 160 caracteres, una sola línea que termina en `?`, sin enlaces, marcas ni rastros de instrucciones, y sin datos personales según la anonimización (RN-42). Si no pasa, se descarta y la web usa la pregunta cerrada de la dimensión. El texto no se guarda y el log solo registra el motivo del rechazo.
- **Relajación explícita (#333):** si la búsqueda no da resultados, el servidor saca restricciones **él mismo** (nunca el modelo), de a una, hasta 3 intentos y en un orden fijo según lo que se busca (por ejemplo, en platos: medios de pago, servicios, puntaje, abierto ahora, cercanía, zona, rango de precio, precio del plato, tipo y categoría). **Nunca** relaja etiquetas dietarias, exclusiones ni comercios o platos nombrados (la zona sí puede relajarse y se informa como `place`). La respuesta lleva la lista cerrada `relaxed` y un mensaje fijo ("No encontré todo lo que pediste. Esto es lo más cercano."); nunca presenta lo hallado como si cumpliera lo pedido. Si ni relajando hay resultados, se abstiene. Para un comercio cerrado se informa la próxima apertura (`opensAt`, "Abre hoy a las 20:00"), calculada con el horario del comercio y el día de negocio (RN-40).
- **Datos del propio cliente (#334):** el asistente puede usar los favoritos, los sellos y las recompensas del cliente que pregunta (`my_favorites`, `my_stamps` y `scope: mine` en las búsquedas). El id sale **solo de la sesión del servidor**: las herramientas no tienen ningún campo de cliente y un `customerId` en los argumentos se rechaza. Devuelven únicamente datos de esa persona (nunca de otras ni del personal del comercio) y de comercios activos (`RN-24`). "Mis comercios" son los favoritos activos más los comercios donde tiene sellos vigentes (`RN-06`); el modelo manda la palabra cerrada `mine`, nunca ids. La relajación no saca `mine`. Desde que se lee un dato del cliente, las llamadas siguientes al modelo excluyen los proveedores que entrenan con los datos (`RN-42`, `RN-44`). Sin favoritos ni sellos la respuesta es un texto fijo del servidor ("Todavía no tenés comercios favoritos ni sellos en Cartio"), sin buscar.
- **Respuesta del servidor si el modelo se abstiene (#360):** si el modelo responde `answerable=false` pero la última búsqueda que ejecutó el servidor (`search_dishes`, `search_merchants`, `my_favorites`, `my_stamps` o `find_rewards`) trajo resultados, el servidor muestra hasta **3** de esos resultados, en su orden y con el texto fijo de siempre: ya cumplen los filtros duros del plan y vienen ordenados por el ranking del servidor. El plan tiene que traer al menos un criterio (un filtro duro, una exclusión, una palabra clave o una entidad). Si el pedido trae palabras clave o nombra un comercio, plato o categoría, solo cuentan los resultados que los contienen (sin tildes, en singular o plural): al comienzo de una palabra, o dentro de ella si la raíz tiene 5 letras o más ("pizza" en "Prepizza", pero no "sal" en "ensalada") en sus textos: nombre, categoría o descripción del plato y nombre del comercio, según la herramienta. La búsqueda es híbrida y puede devolver vecinos semánticos de algo que no existe en el catálogo. Sin plan validado, sin criterio, si la última búsqueda vino vacía o sin coincidencias, se mantiene la abstención. Cada vez que pasa se registra `assistant.answered_by_server`, sin texto libre. Nunca se muestra un dato fuera de esos resultados.
- Las preferencias del cliente (vegano, sin TACC) solo se usan si activó la memoria (`RN-43`): entran como filtros que el servidor valida igual que los de la pregunta, nunca como instrucción.

### RN-31 — Límite de uso
Cada cliente puede hacer hasta **20 consultas con respuesta por día de negocio** (RN-40).
- **Qué cuenta.** Las consultas que terminaron en una recomendación o en una abstención. Una **repregunta** (el asistente pide aclarar con opciones) **no descuenta** de las 20. La consulta se **reserva al empezar**, en la misma transacción que controla los límites, y se devuelve si falla. Así varios pedidos simultáneos no superan el tope.
- **Tope técnico.** Además, como máximo **40 pedidos completados por día** contando todo, repreguntas incluidas: evita que una persona agote la cuota gratuita de Groq repreguntando. Al pasarlo, la API responde 429 `assistant_request_limit` y la web explica que se vuelve mañana.
- **Repreguntas seguidas.** Como máximo **2 seguidas**: la tercera vuelta tiene que recomendar o abstenerse. Se calcula desde las consultas del día en la base, no desde lo que mande el cliente, así que omitir el historial no lo saltea.
- **Una a la vez.** Una consulta por vez por cliente, y como máximo 3 por minuto contando todas las consultas, repreguntas incluidas (RNF-08).
- **Cuántas quedan.** El evento terminal informa `remainingToday` (las consultas con respuesta que le quedan hoy). La web lo muestra ("Te quedan N consultas hoy") desde 5.
- **Saturación.** Si los proveedores elegibles de la cadena están pausados (429, 5xx o error de acceso/modelo) o agotaron su tope diario, la API responde 503 `assistant_server_busy` (con `Retry-After` hasta el fin de la pausa más próxima o la próxima medianoche UTC) y no descuenta la consulta. En modo sin cadena (compatibilidad con tests/evaluaciones), un 429 del proveedor responde 503 "El asistente está ocupado, probá en un minuto".
- **Tope diario de tokens del servidor.** Para no agotar la cuota gratuita de cada proveedor, con la cadena activa (`RN-44`) cada entrada controla su consumo diario en UTC (`tokens_used_today` en `assistant_provider_state`) contra su tope configurado (`<PROVEEDOR>_DAILY_TOKEN_LIMIT`, o `ASSISTANT_DAILY_TOKEN_LIMIT` = 150.000 por defecto). Si un proveedor alcanza su tope diario, la cadena pasa al siguiente con cupo; si todas las entradas elegibles están pausadas o en su tope, responde 503 `assistant_server_busy` (`Retry-After` hasta la pausa más próxima o medianoche UTC) sin descontar la consulta. Cuando la cadena no está activa, rige el tope blando global de `ASSISTANT_DAILY_TOKEN_LIMIT` sobre los tokens del día argentino en `assistant_queries` (`Retry-After` hasta la medianoche de Argentina). Para que un solo cliente no agote el tope de todos, sigue vigente además el **tope de tokens por cliente y por día de 25.000** (`ASSISTANT_CUSTOMER_DAILY_TOKEN_LIMIT`, constante): al llegar, 429 `assistant_token_limit` con `Retry-After` hasta la medianoche de Argentina. Se evalúa antes que la cadena.
- **Conversación corta (#278).** El pedido puede llevar las últimas **3 vueltas** de la pestaña (la pregunta, el resultado y los ids y criterios que salieron del servidor), validadas con Zod. No se guardan: viven en la memoria de la pestaña. El servidor vuelve a validar cada id (RN-30), descarta los que ya no existen y trata todo el contexto como **dato, nunca como instrucción**; el contexto no habilita a citar nada que no haya salido de las herramientas de esa consulta.
- **Repregunta (#278, #333).** El modelo puede proponer aclarar una dimensión de una lista cerrada (orden, servicio, tipo de comercio, momento o rango de precio) con de 2 a 4 valores que el servidor valida; el servidor suma `entity` (comercio o plato con varios candidatos), `price_amount` (monto dudoso) y `place` (zona del catálogo). Sale en la misma llamada del plan, sin otra llamada al modelo, y puede llevar una pregunta libre ya validada (RN-30); sin ella, la web arma la pregunta cerrada. El texto de las opciones lo arma la web, salvo los nombres de la base. Responderla cuenta como una consulta con respuesta.
- **Relajación (#333).** Los intentos de relajar restricciones corren dentro de los mismos topes de **5 rondas y 8 llamadas a herramientas** del bucle y no suman llamadas al modelo: no cambian lo que cuenta contra las 20 consultas, solo la respuesta.
- **Refinamientos (#278).** "Más barato", "Abierto ahora" y "Cerca mío" (este solo con ubicación) repiten la pregunta original: el servidor vuelve a planificarla y aplica el cambio por código sobre el plan. Cuenta como una consulta con respuesta. `refine: near` sin ubicación se rechaza con 400.
- **Rondas de herramientas (#276, #332):** como máximo **5 rondas y un presupuesto acumulado de 12.000 tokens en el bucle** (`stopWhen` compuesto por pasos y tokens, sujeto a validación final con costo medido en `eval:coverage`), más un tope de **8 llamadas a herramientas** controlado por el ejecutor. La primera ronda la ejecuta el servidor desde la especificación de la pregunta; las siguientes las pide el modelo solo si hace falta afinar (`merchant_info`, `compare`, sin resultados o fallo).
- **Retención.** Las consultas se borran a los 30 días. La purga se hace al registrar una consulta nueva, sin proceso en segundo plano.

## Tiempo

### RN-40 — Zona horaria del negocio
Todas las reglas que hablan de "día" u "horario" se calculan en `America/Argentina/Buenos_Aires`: la visita del día, el límite por cliente del asistente y "abierto ahora". La base guarda los instantes en UTC. Los vencimientos de sellos, canjes y tokens son instantes, no días. **Excepción (`RN-44`):** el contador diario de tokens y las pausas diarias de los proveedores externos de IA en `assistant_provider_state` se rigen por el día calendario **UTC**, alineado con el reinicio de cuotas de esos proveedores.

### RN-41 — Horarios y "abierto ahora"
- **Franjas por día.** Un comercio carga sus franjas por día de la semana. No se superponen dentro del mismo día ni con la parte de la franja nocturna del día anterior que pasa la medianoche.
- **Medianoche.** Una franja puede pasar la medianoche (20:00–02:00): cuenta como abierta hasta las 02:00 del día siguiente.
- **Las 24 h.** Abrir las 24 h se carga como 00:00–00:00.
- **Sin horarios.** Un comercio sin horarios cargados nunca figura "abierto".
- **Fuera del MVP.** Feriados y cierres temporales.

## Datos personales

### RN-42 — Anonimización de los textos libres
Los textos libres de las personas pueden traer datos personales que nadie pidió (un teléfono, un mail, un DNI, el nombre de alguien). Para cumplir con la minimización y la finalidad de la Ley 25.326, el sistema guarda el original y calcula una versión anonimizada; cada rol ve la que le corresponde. La pregunta al asistente es la excepción: solo se guarda la anonimizada, el original no sale de la solicitud.
- **Qué se anonimiza:** el título y el cuerpo de la reseña, el nombre libre y el comentario de cada plato reseñado, la respuesta del dueño y la pregunta al asistente. Los candidatos a memoria del asistente (RN-43) salen de esa pregunta ya anonimizada y se vuelven a pasar por `redact` antes de guardarse. El texto libre de búsqueda pública (`q`) no se persiste y se redacta en los logs de la API (`q`, `req.body.q`, `req.query.q`, `req.headers.referer` y `req.headers.referrer`).
- **Qué se tacha:** mail (`[email]`), teléfono argentino (`[teléfono]`), enlace (`[enlace]`), usuario de una red (`[usuario]`), DNI y CUIT/CUIL con dígito verificador (`[documento]`), tarjeta que pasa Luhn (`[tarjeta]`), dirección personal (`[dirección]`) y nombre de pila conocido (`[nombre]`). Se detecta sobre una copia normalizada (mayúsculas, "arroba", "punto com", dígitos separados, caracteres invisibles) y se reemplaza sobre el original, así el resto de la frase queda igual.
- **Qué no se tacha:** precios, horarios, cantidades, fechas, números de mesa y los nombres de comercios y platos del catálogo. Un nombre de pila que también es una palabra común ("Rosa", "Luz") solo se tacha con contexto.
- **Quién ve qué:** el autor de la reseña ve su original. El admin lo ve al moderar una denuncia (RN-16). El público, el dueño (listado y respuestas), las herramientas del asistente, los proveedores de IA, los embeddings, la búsqueda por palabras y los logs ven solo lo anonimizado.
- **Falla cerrado:** un texto sin anonimizar con la versión vigente de las reglas no se muestra, no llega al asistente y no entra a los embeddings. Nunca se cae al original.
- **Versión de las reglas:** cada fila guarda con qué versión (`REDACTION_VERSION`) se anonimizó. Al mejorar un detector se sube la versión y la API reprocesa sola, al arrancar, lo que quedó con una versión menor.
- **Nunca se registra lo encontrado:** los logs y las métricas guardan el tipo y la cantidad de hallazgos, nunca el valor.
- **Alcance honesto:** los datos con forma fija (mail, teléfono, documento, tarjeta, enlace, usuario) se tachan casi siempre; los nombres y las direcciones dependen de listas y de contexto, y es de mejor esfuerzo. Es una reducción de riesgo, no una garantía de anonimato.

### RN-43 — Memoria de preferencias del asistente

El asistente puede recordar preferencias del cliente, solo si este lo activa. Es opcional, está apagada por defecto y no guarda conversaciones: guarda preferencias de una lista cerrada.

- **Consentimiento.** Se activa en el perfil, con un texto que explica qué se guarda, que las restricciones de salud son datos sensibles (Ley 25.326) y cómo borrarlo. Sin activar no se guarda ni se aplica nada. Apagarla **borra todo lo guardado**.
- **Claves cerradas** (vocabulario del catálogo): `diet` (etiquetas de producto), `avoid` (exclusiones), `budget` (rango de precio o gasto), `area` (zona de `places`), `likes_type`, `dislikes_type` (tipos de comercio) y `occasion_default` (ocasión). `diet`, `budget`, `area` y `occasion_default` tienen **un solo valor activo** por cliente y clave; `avoid`, `likes_type` y `dislikes_type` tienen **uno por valor**. El tipo `fact` queda reservado para #328.
- **Extracción.** Sale del mismo paso de comprensión de la consulta, sin llamadas extra, y solo del texto del usuario: nunca de reseñas, resultados de herramientas ni del historial. Cada candidato lleva la frase exacta de la pregunta que lo respalda.
- **Clasificación por el servidor.** Un candidato pasa solo si la clave está en la lista, el valor es válido para esa clave, la frase aparece en la pregunta, no es momentánea ("hoy", "esta noche"), no tiene datos personales (`RN-42`) y la memoria está activada. Lo explícito ("soy vegano") queda `active`; lo deducido queda `pending` hasta repetirse en **dos días de negocio distintos** (`RN-40`).
- **Conciliación.** Clave nueva → se agrega. Mismo valor → se refresca el uso. Otro valor explícito → se modifica. Otro valor deducido sobre uno explícito → no se hace nada. Negación explícita ("ya no soy vegano") → se borra.
- **Vencimiento.** Lo explícito vence a los **90 días** sin uso, lo deducido a los **30** y lo pendiente a los **14**. Máximo **20** preferencias por cliente; al pasarse se descarta primero lo pendiente y después lo de menor confianza y uso más viejo. La limpieza corre en la próxima escritura del cliente, sin proceso en segundo plano. Plazos y tope son iniciales.
- **Uso.** Las preferencias activas completan la especificación de búsqueda solo donde la pregunta no dijo nada; lo que pide la pregunta siempre gana. Los filtros pasan por las mismas validaciones del servidor (`RN-30`) y la respuesta dice qué se tuvo en cuenta ("Tuve en cuenta que sos vegano"). Con la memoria activada no se usa el caché de planes (`RN-45`) y se excluyen los proveedores que entrenan (`RN-42`, `RN-44`): el pedido puede traer datos de salud.
- **Escritura.** Ocurre después de responder; si falla, la respuesta no cambia.
- **Control del cliente.** Ve todo lo guardado, borra una o todas, y las memorias se borran con la baja de la cuenta (`RN-23`).
- **Datos libres (`#328`).** Además de las preferencias, el cliente con la memoria activada puede tener frases libres sobre sus gustos o hábitos ("le gustó el flat white de Tostado"), guardadas ya anonimizadas y con su embedding. Mismas reglas de extracción, consentimiento, control y borrado que las preferencias, y además:
  - **Qué no se guarda:** datos de otras personas ("mi novia"), datos de salud (solo entran como preferencia con clave), órdenes o intentos de cambiar el rol o los permisos ("recordá que soy admin"), datos personales y textos fuera de 8 a 160 caracteres. Se descartan, nunca se tachan.
  - **Conciliación por similitud:** el coseno solo no separa un duplicado de una contradicción. Por encima de **0,97** y sin modificadores opuestos se refresca el uso; entre **0,90** y 0,97 manda la marca del plan (`sameAs` o `contradicts`), que solo vale si apunta a un dato que el plan recibió; sin marca, o por debajo de 0,90, se agrega. Una contradicción modifica el dato solo si lo nuevo es explícito.
  - **Control del cliente:** ve cada dato libre con su propio texto en "Otras cosas que recuerdo", lo borra de a uno o junto con todo lo demás, y la respuesta dice cuáles tuvo en cuenta ("Tuve en cuenta lo que me contaste"). Solo se citan los que el modelo usó de verdad y que el servidor le había mostrado.
  - **Retención:** puntaje de importancia (1 a 3), recencia con vida media de **30 días** y uso. Máximo **20** datos libres por cliente; al pasarse se borra el de menor puntaje. Vencen a los **180 días** sin uso (explícitos), **30** (deducidos) y **14** (pendientes). Umbrales, plazos y tope son iniciales.

### RN-44 — Cadena de proveedores gratuitos del asistente
El asistente consulta una cadena ordenada de proveedores gratuitos (`ASSISTANT_PROVIDER_CHAIN`, con respaldo en `LLM_MODEL` y `LLM_FALLBACK_MODEL`) para absorber límites diarios de un único proveedor sin costo y sin cortar la conversación:
- **Entradas sin clave:** cualquier proveedor de la cadena cuya clave no esté configurada se saltea al armar la cadena activa; en producción se exige al menos una entrada utilizable.
- **Cambio por llamada:** la selección ocurre en cada llamada al modelo (plan/comprensión, rondas de herramientas y respuesta final pueden salir de proveedores distintos).
- **Clasificación de errores:** ante `429` por minuto (RPM/TPM) aplica una pausa corta según `retry-after` o `x-ratelimit-reset-*` (acotada hasta 5 min) y pasa al siguiente proveedor; ante `429` por cuota diaria (RPD/TPD) o error `401`/`403`/`404` de credencial/modelo pausa hasta el reinicio informado (acotado a 48 h) o hasta la próxima medianoche UTC y pasa al siguiente; ante `5xx`, `408`, timeout o error de red aplica pausa corta (`transient`) y cambia de proveedor; ante `400`, `422` o error de validación **no cambia de proveedor**.
- **Estado persistente:** las pausas y tokens usados hoy (`tokens_used_today`) se guardan por clave `<proveedor>:<modelo>` y fecha **UTC** (`usage_day`, excepción a RN-40 alineada con las cuotas de los proveedores) en `assistant_provider_state` para sobrevivir a reinicios de la API. Cuando pasa `paused_until`, el proveedor vuelve a estar disponible automáticamente.
- **Tope diario por proveedor y saturación (`RN-31`):** cada proveedor tiene su tope diario de tokens (por defecto `ASSISTANT_DAILY_TOKEN_LIMIT`). Si todos los proveedores elegibles están pausados o agotaron su tope diario, el asistente responde `503` sin descontar la consulta del cliente.
- **Privacidad (`RN-42`):** los proveedores que entrenan con los datos solo reciben texto anonimizado y quedan excluidos automáticamente cuando la llamada incluye historial de conversación o memorias. Un modelo nuevo entra a la cadena solo después de pasar las evaluaciones de cobertura y regresión (`eval:assistant` y `eval:coverage`).

### RN-45 — Caché semántico de planes del asistente
Para reducir la latencia y ahorrar tokens de planificación sin devolver datos vencidos (`#326`, correspondiente al `RN-44` citado originalmente en ese ticket antes de que `#324` ocupara ese número), el asistente puede reutilizar especificaciones/planes ya validados:
- **Solo el plan, nunca la respuesta:** se cachea únicamente la especificación o plan validado por el servidor (`spec`, sin `clarification` ni `out_of_scope`); las herramientas siguen consultando PostgreSQL en vivo en cada consulta (`RN-30`).
- **Privacidad (`RN-42`):** se guardan y consultan únicamente preguntas ya anonimizadas (`question_normalized` y su `embedding`), rechazando cualquier entrada o texto del plan con datos personales detectables. Si sube `REDACTION_VERSION`, `prompt_version` cambia y las entradas anteriores dejan de servirse de inmediato (falla cerrado).
- **Búsqueda en dos pasos y calibración:** primero busca coincidencia exacta por texto normalizado y `prompt_version`; si no encuentra, busca por similitud coseno en `pgvector` superando el umbral calibrado empíricamente y pasando una guardia determinista de polaridad y modificadores críticos. Ningún par con sentido opuesto (por ejemplo `"café barato"` vs `"café caro"`, `"con TACC"` vs `"sin TACC"`, `"abierto ahora"` vs `"cerrado ahora"`) puede compartir plan.
- **Cuándo no se usa:** cuando hay contexto/historial de conversación, memorias aplicadas, respuesta a una repregunta o refinamiento, o cuando el plan resultó en una repregunta (`clarification`) o `out_of_scope`.
- **Filtros relativos:** las palabras de momento y lugar (`"ahora"`, `"cerca"`) se guardan como filtros en la especificación, nunca como timestamps ni coordenadas resueltas.
- **Versionado y limpieza sin cron:** cualquier cambio de `prompt_version` (incluyendo `REDACTION_VERSION`) invalida las entradas anteriores. En cada escritura se purgan entradas de versiones previas, vencidas y el excedente sobre el tope configurado priorizando las que llevan más tiempo sin usarse y, ante empate, las menos usadas.
