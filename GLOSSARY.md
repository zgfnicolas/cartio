# Cartio

Lenguaje del dominio de Cartio: menús de comercios gastronómicos, sellos por visita, canjes, reseñas verificadas y un asistente de IA. Cada término tiene su nombre canónico en español (documentación, interfaz, commits) y en inglés (código, base de datos, API).

## Personas y roles

**Visitante** (`Visitor`):
Una persona que usa Cartio sin iniciar sesión. Puede ver **Comercios**, menús y **Reseñas**, y nada más.
_Evitar_: anónimo, invitado, guest

**Usuario** (`User`):
Una cuenta registrada en Cartio. Tiene un rol global: **Cliente** o **Administrador**.
_Evitar_: cuenta, account

**Cookie indicadora de sesión** (`__Host-cartio-session`):
Cookie sin secretos que la API emite junto con la de refresh para que `proxy.ts` sepa que hay una sesión abierta y redirija al login. No autoriza nada; la API sigue decidiendo (ADR 0014).
_Evitar_: cookie de sesión (es la de refresh)

**Sesión** (`Session`):
Un inicio de sesión y su familia de refresh tokens en un dispositivo. Cada rotación deja una fila en `sessions` con el mismo vencimiento absoluto.

**Baja** (`deactivation`):
El cierre de un **Usuario** a pedido suyo. Deja de poder usarse, pero su historial no se borra.
_Evitar_: borrado, eliminación, delete

**Cliente** (`Customer`):
Un **Usuario** que visita **Comercios**, suma **Sellos**, pide **Canjes** y escribe **Reseñas**.
_Evitar_: client (choca con cliente HTTP), consumidor, buyer

**Administrador** (`Admin`):
Un **Usuario** que da de alta **Comercios** y modera **Denuncias**.
_Evitar_: superusuario, moderador

**Miembro del comercio** (`MerchantMember`):
La relación entre un **Usuario** y un **Comercio**, con el rol **Dueño** o **Empleado**.
_Evitar_: staff member, colaborador

**Dueño** (`Owner`):
Un **Miembro del comercio** que administra su menú, sus **Recompensas** y sus **Empleados**.
_Evitar_: admin, propietario, manager

**Empleado** (`Staff`):
Un **Miembro del comercio** que opera el **Modo caja**: registra **Visitas** y entrega **Canjes**.
_Evitar_: employee, cajero, encargado

**Perfil** (`Profile`):
El nombre y la foto de un **Usuario**, en `/api/v1/me`. El email forma parte de la cuenta y no se edita.
_Evitar_: account, configuración

**Modo caja** (`CashierMode`):
La pantalla con la que un **Miembro del comercio**, con su propia sesión, registra **Visitas** y entrega **Canjes** en el mostrador.
_Evitar_: punto de venta, POS, terminal

## Comercio y menú

**Comercio** (`Merchant`):
Un local gastronómico publicado en Cartio, con su menú, sus **Horarios** y su **Programa de sellos**.
_Evitar_: store, shop, business, local, restaurante (es solo un tipo)

**Comercio desactivado** (`inactive Merchant`):
Un **Comercio** que el **Administrador** sacó de circulación. No se ve ni opera hasta que se reactiva, pero sus **Cartones** siguen visibles para sus **Clientes**.
_Evitar_: comercio borrado, cerrado, suspendido

**Tipo de comercio** (`MerchantType`):
La categoría cerrada de un **Comercio**: restaurante, cafetería, heladería, comida rápida o panadería.
_Evitar_: rubro, category

**Rango de precio** (`priceRange`):
El gasto por persona que declara el **Dueño** para su **Comercio**, de $ a $$$$.
_Evitar_: precio promedio, categoría de precio

**Horario** (`OpeningHours`):
Las franjas en que un **Comercio** está abierto, por día de la semana.
_Evitar_: schedule, agenda

**Meta OKR** (`OkrTarget`):
El objetivo cuantitativo mensual o trimestral configurado por el **Dueño** (o sugerido por el catálogo) para seguir el avance del **Comercio** en el tablero de métricas.
_Evitar_: objetivo genérico, target suelto

**Categoría del menú** (`MenuCategory`):
Una sección del menú de un **Comercio** que agrupa **Productos**.
_Evitar_: rubro, sección

**Producto** (`MenuItem`):
Un plato o bebida del menú de un **Comercio**, con su precio y su disponibilidad.
_Evitar_: product, dish, plato (en el código)

**Producto agotado** (`unavailable MenuItem`):
Un **Producto** que sigue en el menú pero hoy no se puede pedir.
_Evitar_: sin stock, deshabilitado

**Producto archivado** (`archived MenuItem`):
Un **Producto** que salió del menú. No se borra, para conservar las **Reseñas** y **Recompensas** que lo nombran.
_Evitar_: producto borrado, eliminado

**Favorito** (`Favorite`):
Un **Comercio** que un **Cliente** marcó para encontrarlo rápido.
_Evitar_: guardado, bookmark, seguido

## Sellos y canjes

**Visita** (`Visit`):
La prueba de una compra de un **Cliente** en un **Comercio**, validada por el servidor. Habilita un **Sello** y una **Reseña**.
_Evitar_: check-in, compra, ticket

**Visita anulada** (`voided Visit`):
Una **Visita** que el **Dueño** invalidó. Queda en el historial y sigue ocupando su **Día de negocio**, pero no da **Sello** ni habilita **Reseña**.
_Evitar_: visita borrada, visita cancelada

**Token QR** (`QrToken`):
Un código de un solo uso y corta vida que prueba una **Visita**. Viaja en un **QR del cliente** o en un **QR del comercio**.
_Evitar_: code, código QR (para el token)

**QR del cliente** (`customer QR`):
El QR que muestra el **Cliente** en su celular para que un **Empleado** lo escanee y confirme la **Visita**.
_Evitar_: método A, QR personal

**QR del comercio** (`merchant QR`):
El QR rotativo que muestra el **Modo caja** para que el **Cliente** lo escanee cerca del mostrador.
_Evitar_: método B, QR del local

**Sello** (`Stamp`):
La unidad de fidelidad que gana un **Cliente** por cada **Visita**. Vence según el **Programa de sellos**.
_Evitar_: point, seal, punto

**Programa de sellos** (`StampProgram`):
Las condiciones de un **Comercio** para sus **Sellos**, como el vencimiento.
_Evitar_: loyalty card, plan de fidelidad

**Mis comercios** (`mine`):
Los **Favoritos** activos de un **Cliente** más los **Comercios** donde tiene **Sellos** vigentes. Es el alcance que el asistente usa cuando alguien pide "mis favoritos" o "mis lugares" (RN-30).
_Evitar_: guardados, lugares frecuentes

**Sello por vencer**:
Un **Sello** vigente que vence dentro de los próximos 30 días (RN-06). El asistente lo cuenta en el avance del **Cartón** (`stampProgress`).
_Evitar_: sello caducado (un sello vencido ya no cuenta)

**Cartón** (`StampCard`):
La vista de los **Sellos** vigentes de un **Cliente** en un **Comercio**.
_Evitar_: tarjeta, wallet

**Recompensa** (`Reward`):
Un **Producto** del menú que un **Comercio** regala a cambio de una cantidad de **Sellos**; por ejemplo, un café por 10 **Sellos**.
_Evitar_: prize, premio, beneficio, descuento

**Canje** (`Redemption`):
El cambio de **Sellos** por una **Recompensa**: el **Cliente** lo pide y un **Empleado** lo entrega. Mientras no se entrega, el **Cliente** puede cancelarlo, y vence solo si nadie lo entrega a tiempo.
_Evitar_: exchange, cobro

**Código de canje** (`redemption code`):
El número corto que muestra el **Cliente** y que el **Empleado** ingresa para entregar su **Canje**.
_Evitar_: PIN, cupón

## Reseñas

**Reseña** (`Review`):
La opinión de un **Cliente** sobre un **Comercio**, atada a una **Visita**.
_Evitar_: comment, rating, opinión

**Respuesta a reseña** (`ReviewReply`):
La contestación pública de un **Dueño** a una **Reseña**.
_Evitar_: comentario, réplica

**Anonimización** (`redaction`):
Reemplazo de los datos personales de un texto libre (mail, teléfono, documento, tarjeta, enlace, usuario, dirección, nombre) por una etiqueta como `[teléfono]` (RN-42). El texto anonimizado se guarda aparte (`body_redacted`) y es el único que ven el público, el dueño y el asistente.
_Evitar_: censura, sanitización, enmascarado

**Foto de reseña** (`ReviewPhoto`):
Una imagen que el **Cliente** adjunta a su **Reseña**.
_Evitar_: imagen, adjunto

**Denuncia** (`ReviewFlag`):
El aviso de que una **Reseña** puede violar las normas, para que la revise un **Administrador**.
_Evitar_: report (choca con informe), reclamo

**Puntuación** (`averageScore`):
El promedio simple de las **Reseñas** publicadas: de su puntuación general para un **Comercio**, y del puntaje que recibió el **Producto** dentro de ellas para un **Producto**. Es la que ve el usuario.
_Evitar_: rating, nota, estrellas (en el código)

**Nuevo** (`isNew`):
La marca de un **Comercio** o **Producto** con menos de 3 **Reseñas**, que todavía no muestra **Puntuación**.
_Evitar_: sin calificar, sin puntaje

**Reseña oculta** (`hidden Review`):
Una **Reseña** que el **Administrador** sacó de la vista pública, con o sin **Denuncia**. Deja de contar para la **Puntuación**.
_Evitar_: reseña borrada, censurada

**Puntaje ajustado** (`adjustedScore`):
El puntaje de un **Comercio** o un **Producto** corregido por la cantidad de **Reseñas**, para comparar con justicia.
_Evitar_: rating, promedio, score

**Destacados** (`highlights`):
Los **Comercios** y **Productos** con mejor **Puntaje ajustado** que la portada muestra primero.
_Evitar_: ranking, top, recomendados

## Asistente

**Asistente** (`Assistant`):
La IA que recomienda **Comercios** y **Productos** usando solo datos de Cartio.
_Evitar_: bot, chat, chatbot

**Consulta al asistente** (`AssistantQuery`):
Una pregunta de un **Cliente** al **Asistente**; cuenta para su límite diario, salvo cuando el asistente solo repregunta (RN-31).
_Evitar_: prompt, mensaje, chat

**Memoria del asistente** (`AssistantMemory`):
Preferencias opcionales de un **Cliente** (dieta, qué evita, presupuesto, zona, tipos de comercio, ocasión) que el **Asistente** aplica a sus búsquedas. Apagada por defecto; el cliente la ve, la borra y la apaga cuando quiere (RN-43).
_Evitar_: perfil del usuario, historial del asistente, caché

**Preferencia** (`Preference`):
Una entrada de la **Memoria del asistente** con clave cerrada y valor del vocabulario del catálogo, activa o pendiente de confirmación.
_Evitar_: gusto, setting

**Dato libre** (`fact`):
Una entrada de la **Memoria del asistente** con una frase corta sobre los gustos o hábitos del propio **Cliente** ("evita lugares ruidosos"), guardada con su embedding. No tiene clave cerrada (RN-43).
_Evitar_: nota, recuerdo, memoria libre

**Conciliación de memorias** (`reconciliation`):
Decidir qué hacer con una memoria nueva frente a las ya guardadas: agregar, refrescar el uso, modificar o no hacer nada. En los **Datos libres** se apoya en la similitud de los embeddings y en la marca del plan (RN-43).
_Evitar_: merge, sincronización

**Consentimiento de memoria** (`consent`):
La decisión del **Cliente** de activar la memoria, con su fecha (`consented_at`). Apagarla borra todo lo guardado.
_Evitar_: opt-in, permiso

**Repregunta** (`Clarification`):
La aclaración que pide el **Asistente** cuando la pregunta es ambigua (y el servidor lo confirma), con 2 a 4 opciones cerradas y, a veces, una pregunta libre ya validada. No descuenta de las 20 consultas diarias; como máximo 2 seguidas.
_Evitar_: pregunta de seguimiento, confirmación

**Relajación de restricciones** (`Relaxation`):
Cuando una búsqueda no da resultados, el servidor saca restricciones de a una, en un orden fijo y hasta 3, y avisa cuáles (`relaxed`). Nunca relaja dietas, exclusiones ni comercios o platos pedidos por nombre (RN-30).
_Evitar_: aflojar filtros, resultado aproximado

**Refinamiento** (`Refinement`):
Un cambio sobre la última respuesta del **Asistente** ("Más barato", "Abierto ahora", "Cerca mío"). Cuenta como una consulta con respuesta.
_Evitar_: filtro rápido, atajo

**Insight** (`Insight`):
Resumen agregado y anonimizado de un **Comercio** (`merchant_insights`) o de un **Producto** (`menu_item_insights`) calculado en la base para el **Asistente**.
_Evitar_: métrica cruda, analítica

**Lugar** (`Place`):
Zona o punto de referencia con nombre, alias, centro geográfico y radio en metros (`places`) para búsquedas por zona del **Asistente** y del selector de zona aproximada del navbar (`#400`).
_Evitar_: barrio suelto, POI, punto de interés

**Vocabulario** (`Vocabulary`):
Catálogo único en español de tipos de comercio, categorías activas, etiquetas, servicios, medios de pago, ocasiones, momentos, modos de servicio, esperas y **Lugares**, junto con sus alias (`AgentVocabulary`).
_Evitar_: diccionario ad-hoc, taxonomía

**Cadena de proveedores** (`ProviderChain`):
Secuencia ordenada de proveedor y modelo (`ASSISTANT_PROVIDER_CHAIN`) con la que el **Asistente** selecciona una entrada disponible por llamada al modelo y salta a la siguiente ante cuota agotada o falla transitoria (`RN-44`).
_Evitar_: lista de modelos, pool de APIs

**Pausa de proveedor** (`ProviderPause`):
Inhabilitación temporal persistida en `assistant_provider_state` para una entrada `<provider>:<model>` cuando devuelve `429`, error transitorio o error de credencial/modelo hasta que vence `paused_until` (`RN-44`).
_Evitar_: bloqueo, ban, circuit breaker global

**Caché de planes** (`PlanCache`):
Almacén semántico (`assistant_plan_cache`) de especificaciones/planes ya validados para preguntas independientes y anonimizadas del **Asistente**, versionado por prompt y `REDACTION_VERSION`, con búsqueda exacta + `pgvector` y guardia determinista de polaridad (`RN-45`).
_Evitar_: caché de respuestas, memoria del asistente

**Especificación de búsqueda** (`AssistantQuerySpec`):
Contrato tipado en `@cartio/shared` (`assistantQuerySpecSchema`) que describe la intención, entidades vinculadas, restricciones duras, exclusiones, preferencias blandas, orden y ambigüedades extraídas de la pregunta del cliente (`RN-30`, `#331`).
_Evitar_: plan viejo, prompt spec, filtro libre

**Restricción dura** (`HardConstraint`):
Condición obligatoria que todo candidato tiene que cumplir sí o sí para aparecer en la recomendación (`hard` en `AssistantQuerySpec`, p. ej. dieta, precio máximo, horario o exclusiones).
_Evitar_: filtro estricto, regla fija

**Preferencia blanda** (`SoftPreference`):
Cualidad deseable que suma puntos o ordena candidatos sin descartarlos cuando falta un dato exacto (`soft` en `AssistantQuerySpec`, p. ej. ambiente tranquilo, rápido o porciones abundantes).
_Evitar_: hint blando, boost libre

**Sinónimo de búsqueda** (`SearchSynonym`):
Mapeo determinista curado (`search_synonyms`) entre un modismo o alias local (p. ej. `milanga`, `sin gluten`) y un término, categoría, tipo de comercio, etiqueta alimentaria, servicio, medio de pago o preferencia del catálogo (`#331`).
_Evitar_: diccionario libre, alias de prompt

## Tiempo

**Día de negocio** (`businessDate`):
El día calendario en hora de Argentina en que ocurre algo, usado por las reglas de "una vez por día".
_Evitar_: local date, día, fecha local
