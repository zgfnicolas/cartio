# Percepción, decisión e interacción

## Jerarquía (Von Restorff, Gestalt)
- Jerarquía explícita por pantalla: primario (una sola acción, en `orange`) → secundario (`paper`) → soporte → decorativo. "Si todo destaca, nada destaca."
- Un color fuerte por pantalla (docs/design.md). Si hay dos botones `orange` a la vista, uno sobra.
- Similitud: lo que se ve igual se comporta igual. `destructive` (`error`) nunca se parece a primario.
- Proximidad con la escala de espaciado:
  - dentro de un campo (etiqueta, input, ayuda): `space-1`;
  - entre campos de un grupo: `space-4`;
  - entre tarjetas o grupos: `space-6`.

  El espaciado uniforme destruye las agrupaciones. Una región común (tarjeta, `fieldset`) solo cuando el espacio no alcanza: si todo es una tarjeta, nada está agrupado.
- Serial position: lo más usado al principio de la navegación. No reordenes ítems para "hackear la memoria": rompe la memoria espacial.

## Decisión y carga cognitiva (Hick, Miller, Tesler)
- Priorizá, agrupá, filtrá y revelá de a poco, sin esconder lo que el usuario necesita para decidir. La tarjeta de comercio muestra lo justo para elegir: nombre, tipo, distancia, horario, puntaje y sellos.
- Reconocer antes que recordar: el cartón dice cuántos sellos faltan, qué se gana y cuándo vencen; el canje muestra el código y el comercio; el paso 3 de la reseña resume los pasos 1 y 2.
- Chunking: formularios en `fieldset` con `legend`; los códigos de canje y los contadores en `mono` (docs/design.md).
- Tesler: el sistema absorbe lo que puede calcular (la distancia, "Abierto ahora", el día de negocio de RN-40); el usuario solo verifica.
- Occam: antes de agregar un modal, un paso o un patrón nuevo, preguntá si alcanza con lo que ya existe.
- Carga extrínseca: sin modales que nadie pidió ni banners que tapen la tarea, sobre todo en la caja.

## Familiaridad (Jakob, Postel, signifiers)
```tsx
// ✗ rompe abrir en otra pestaña, el clic del medio y la semántica
<div onClick={() => navigate(`/merchants/${id}`)}>Ver</div>
// ✓
<Link href={`/comercios/${id}`}>Ver ficha de {name}</Link>
```
- La UI usa el modelo del usuario, no el de la base: nunca un enum crudo en pantalla.
  ```ts
  const LABEL_REDEMPTION: Record<RedemptionStatus, string> = {
    pending: "Esperando que el local lo entregue",
    delivered: "Entregado",
    expired: "Venció",
  };
  ```
- Formatos con `Intl` y `es-AR`: `new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS" })` y `new Intl.RelativeTimeFormat("es-AR", { numeric: "auto" })`.
- Postel: liberal al aceptar y estricto al guardar. El teléfono acepta espacios, guiones y paréntesis, y se normaliza con el esquema Zod antes de enviarlo.
- Íconos de lucide con su significado convencional; nunca se reasignan.
- Signifiers: lo tocable parece tocable (borde de tinta y sombra dura); lo deshabilitado explica por qué.

## Interacción motora (Fitts, steering)
- Áreas táctiles de 44 px como mínimo y 48 px en la caja (docs/design.md). Para un ícono chico, se agranda el área sin agrandar lo visual:
  ```tsx
  <button type="button" aria-label="Cerrar" className="relative size-8 after:absolute after:-inset-2 after:content-['']">
    <X aria-hidden="true" />
  </button>
  ```
- Acciones frecuentes grandes y cerca del pulgar: "Mostrar mi QR" y "Escanear" abajo en el celular.
- Lo destructivo lejos de lo frecuente ("Cancelar canje" nunca pegado a "Entregar").
- Nada depende del hover: en el celular no existe. Menús planos antes que submenús en cascada.

## Onboarding (paradoja del usuario activo)
- La gente prefiere usar antes que leer. Los estados vacíos enseñan: qué es esto, por qué importa y un CTA ("Todavía no sumaste sellos. Buscá un comercio y mostrá tu QR en la caja.").
- Tours cortos y salteables, o ninguno.
- Lo esencial nunca depende de un tooltip: no existe en el celular.
- Ayuda en el mismo lugar en todas las pantallas (WCAG 3.2.6).
