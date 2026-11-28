# Cartio

Lenguaje del dominio de Cartio: menús de comercios gastronómicos, sellos por visita, canjes, reseñas verificadas y un asistente de IA. Cada término tiene su nombre canónico en español (documentación, interfaz, commits) y en inglés (código, base de datos, API).

## Personas y roles

**Usuario** (`User`):
Una cuenta registrada en Cartio. Tiene un rol global: **Cliente** o **Administrador**.
_Evitar_: cuenta, account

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
Un **Miembro del comercio** que opera la caja: registra **Visitas** y entrega **Canjes**.
_Evitar_: employee, cajero, encargado

## Comercio y menú

**Comercio** (`Merchant`):
Un local gastronómico publicado en Cartio, con su menú, sus **Horarios** y su **Programa de sellos**.
_Evitar_: store, shop, business, local, restaurante (es solo un tipo)

**Tipo de comercio** (`MerchantType`):
La categoría cerrada de un **Comercio**: restaurante, cafetería, heladería, comida rápida o panadería.
_Evitar_: rubro, category

**Horario** (`OpeningHours`):
Las franjas en que un **Comercio** está abierto, por día de la semana.
_Evitar_: schedule, agenda

**Categoría del menú** (`MenuCategory`):
Una sección del menú de un **Comercio** que agrupa **Productos**.
_Evitar_: rubro, sección

**Producto** (`MenuItem`):
Un plato o bebida del menú de un **Comercio**, con su precio y su disponibilidad.
_Evitar_: product, dish, plato (en el código)

## Sellos y canjes

**Visita** (`Visit`):
La prueba de una compra de un **Cliente** en un **Comercio**, validada por el servidor. Habilita un **Sello** y una **Reseña**.
_Evitar_: check-in, compra, ticket

**Token QR** (`QrToken`):
Un código de un solo uso y corta vida que prueba una **Visita**. Lo muestra el **Cliente** o el **Comercio**.
_Evitar_: code, código QR (para el token)

**Sello** (`Stamp`):
La unidad de fidelidad que gana un **Cliente** por cada **Visita**. Vence según el **Programa de sellos**.
_Evitar_: point, seal, punto

**Programa de sellos** (`StampProgram`):
Las condiciones de un **Comercio** para sus **Sellos**, como el vencimiento.
_Evitar_: loyalty card, plan de fidelidad

**Cartón** (`StampCard`):
La vista de los **Sellos** vigentes de un **Cliente** en un **Comercio**.
_Evitar_: tarjeta, wallet

**Recompensa** (`Reward`):
Lo que ofrece un **Comercio** a cambio de una cantidad de **Sellos**.
_Evitar_: prize, premio, beneficio

**Canje** (`Redemption`):
El cambio de **Sellos** por una **Recompensa**: el **Cliente** lo pide y un **Empleado** lo entrega.
_Evitar_: exchange, cobro

## Reseñas

**Reseña** (`Review`):
La opinión de un **Cliente** sobre un **Comercio**, atada a una **Visita**.
_Evitar_: comment, rating, opinión

**Respuesta a reseña** (`ReviewReply`):
La contestación pública de un **Dueño** a una **Reseña**.
_Evitar_: comentario, réplica

**Denuncia** (`ReviewFlag`):
El aviso de que una **Reseña** puede violar las normas, para que la revise un **Administrador**.
_Evitar_: report (choca con informe), reclamo

**Puntaje ajustado** (`adjustedScore`):
El puntaje de un **Comercio** o un **Producto** corregido por la cantidad de **Reseñas**, para comparar con justicia.
_Evitar_: rating, promedio, score

## Asistente

**Asistente** (`Assistant`):
La IA que recomienda **Comercios** y **Productos** usando solo datos de Cartio.
_Evitar_: bot, chat, chatbot

**Consulta al asistente** (`AssistantQuery`):
Una pregunta de un **Cliente** al **Asistente**; cuenta para su límite diario.
_Evitar_: prompt, mensaje, chat

## Tiempo

**Día de negocio** (`businessDate`):
El día calendario en hora de Argentina en que ocurre algo, usado por las reglas de "una vez por día".
_Evitar_: local date, día, fecha local
