# Formularios y componentes

## Formulario con React Hook Form + Zod
```tsx
// features/resenas/ui/FormResena.tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CrearResenaBody } from "<paquete de packages/shared>";   // usá el nombre de su package.json

export function FormResena({ visitaId }: { visitaId: string }) {
  const crear = useCrearResena();
  const form = useForm<CrearResenaBody>({
    resolver: zodResolver(CrearResenaBody),          // el mismo esquema que valida la API
    defaultValues: { visitaId, puntaje: 0, texto: "" },
    mode: "onBlur",                                  // validar al salir del campo, no en cada tecla
  });

  const onSubmit = form.handleSubmit(async (datos) => {
    try {
      await crear.mutateAsync(datos);
    } catch (e) {
      aplicarErroresDelServidor(form, e);            // 400 → errores por campo; 409 (RN-11) → mensaje general
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {form.formState.errors.root && <p role="alert" className="text-error">{form.formState.errors.root.message}</p>}
      <CampoTexto control={form.control} name="texto" etiqueta="Contanos cómo te fue" />
      <Button type="submit" aria-disabled={form.formState.isSubmitting}>
        {form.formState.isSubmitting ? "Publicando…" : "Publicar reseña"}
      </Button>
    </form>
  );
}
```
- El cliente valida para dar feedback; la API es la autoridad. Un error del servidor nunca borra lo que el usuario escribió.
- `shouldFocusError` (activo por defecto) lleva el foco al primer campo con error.
- No deshabilites el botón de envío sin explicar qué falta: dejalo habilitado y mostrá los errores.
- Campo: etiqueta visible, input a 16 px, `aria-invalid` y el error asociado con `aria-describedby` (docs/design.md › Campo de formulario).

## UI optimista
Solo si el éxito es muy probable, la operación es reversible y el fallo se comunica (por ejemplo, marcar un comercio como favorito). Nunca para sumar sellos (RN-01: el servidor decide), canjes, borrados ni nada con efectos que el usuario no puede deshacer.

```ts
useMutation({
  mutationFn: marcarFavorito,
  onMutate: async (id) => {
    await qc.cancelQueries({ queryKey: favoritosKeys.todos });
    const previo = qc.getQueryData(favoritosKeys.todos);
    qc.setQueryData(favoritosKeys.todos, (xs: string[] = []) => [...xs, id]);
    return { previo };
  },
  onError: (_e, _id, ctx) => qc.setQueryData(favoritosKeys.todos, ctx?.previo),   // rollback visible
  onSettled: () => qc.invalidateQueries({ queryKey: favoritosKeys.todos }),
});
```

## API de componentes
```tsx
type VistaCartonesProps =
  | { estado: "cargando" }
  | { estado: "error"; reintentar: () => void }
  | { estado: "listo"; cartones: CartonVM[] };

export function VistaCartones(props: VistaCartonesProps) {
  switch (props.estado) {
    case "cargando": return <CartonesSkeleton />;
    case "error":    return <EstadoError mensaje="No pudimos cargar tus cartones." onReintentar={props.reintentar} />;
    case "listo":    return props.cartones.length === 0
      ? <EstadoVacio titulo="Todavía no sumaste sellos" accion={<Link to="/comercios">Buscar comercios</Link>} />
      : <ListaCartones cartones={props.cartones} />;
  }
}
```
- `ref` es una prop común en React 19 (sin `forwardRef`); extender `React.ComponentProps<"button">` hereda los atributos nativos y ARIA.
- Variantes como unión, nunca booleanos combinables.
- Callbacks con datos del dominio (`onCanjear(recompensaId)`), no eventos crudos si el padre no los necesita.
- Composición con `children` antes que props de configuración (`titulo`, `iconoHeader`, `footer`…).
- Combobox, menú, diálogo y hojas: usá las primitivas de shadcn, no los reimplementes.

## Hooks propios
- Se justifican si usan otros hooks y encapsulan lógica con estado reutilizable (`useFiltrosComercios`, `useUbicacion`, `useCuentaRegresiva`).
- Una función que no usa hooks es una función (`formatearDistancia`, `aCartonVM`).
- Un hook comparte lógica, no estado: dos componentes con `useUbicacion()` piden la ubicación dos veces si no se comparte por Context o por la caché de TanStack Query.

## DTO → view model
```ts
// features/comercios/model/comercio.mapper.ts
const distancia = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

export function aTarjetaComercioVM(dto: ComercioDTO): TarjetaComercioVM {
  return {
    id: dto.id,
    nombre: dto.nombre,
    distancia: dto.distanciaMetros < 1000 ? `${dto.distanciaMetros} m` : `${distancia.format(dto.distanciaMetros / 1000)} km`,
    puntaje: dto.cantidadResenas < 3 ? "Nuevo" : dto.puntaje.toFixed(1),   // docs/design.md: menos de 3 reseñas dice "Nuevo"
  };
}
```
Desacoplá cuando varias pantallas consumen el mismo DTO con necesidades distintas. Para un CRUD simple alcanza con el DTO tipado.

## Organización por features
```
apps/web/src/
├── app/                  # rutas, providers, layout
├── features/
│   └── comercios/
│       ├── api/          # queries y mutations
│       ├── model/        # mappers y tipos (solo si aportan)
│       ├── ui/           # componentes de la feature
│       └── index.ts      # API pública mínima
├── components/
│   └── ui/               # primitivas de shadcn
├── lib/                  # cliente HTTP tipado, utils (cn)
└── styles/globals.css
```
- Una feature simple es una carpeta con dos archivos; no armes capas sin complejidad que lo pida.
- Las features se importan entre sí solo por su `index.ts`; `components/ui` y `lib` no importan de `features/`.
- Antes de crear la estructura, mirá la que ya existe en `apps/web/src/` y seguila.
