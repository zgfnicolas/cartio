# Formularios y componentes

## Formulario con React Hook Form + Zod
```tsx
// features/reviews/ui/ReviewForm.tsx
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { CreateReviewBody } from "<paquete de packages/shared>";   // usá el nombre de su package.json

export function ReviewForm({ visitId }: { visitId: string }) {
  const create = useCreateReview();
  const form = useForm<CreateReviewBody>({
    resolver: zodResolver(CreateReviewBody),          // el mismo esquema que valida la API
    defaultValues: { visitId, score: 0, text: "" },
    mode: "onBlur",                                  // validar al salir del campo, no en cada tecla
  });

  const onSubmit = form.handleSubmit(async (data) => {
    try {
      await create.mutateAsync(data);
    } catch (e) {
      applyServerErrors(form, e);            // 400 → errores por campo; 409 (RN-11) → mensaje general
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {form.formState.errors.root && <p role="alert" className="text-error">{form.formState.errors.root.message}</p>}
      <FieldText control={form.control} name="text" label="Contanos cómo te fue" />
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
  mutationFn: marcarFavorite,
  onMutate: async (id) => {
    await qc.cancelQueries({ queryKey: favoritesKeys.all });
    const previous = qc.getQueryData(favoritesKeys.all);
    qc.setQueryData(favoritesKeys.all, (xs: string[] = []) => [...xs, id]);
    return { previous };
  },
  onError: (_e, _id, ctx) => qc.setQueryData(favoritesKeys.all, ctx?.previous),   // rollback visible
  onSettled: () => qc.invalidateQueries({ queryKey: favoritesKeys.all }),
});
```

## API de componentes
```tsx
type ViewStampCardsProps =
  | { status: "loading" }
  | { status: "error"; retry: () => void }
  | { status: "listo"; stampCards: StampCardVM[] };

export function ViewStampCards(props: ViewStampCardsProps) {
  switch (props.status) {
    case "loading": return <StampCardsSkeleton />;
    case "error":    return <ErrorState message="No pudimos cargar tus cartones." onRetry={props.retry} />;
    case "listo":    return props.stampCards.length === 0
      ? <EmptyState title="Todavía no sumaste sellos" action={<Link href="/comercios">Buscar comercios</Link>} />
      : <StampCardList stampCards={props.stampCards} />;
  }
}
```
- `ref` es una prop común en React 19 (sin `forwardRef`); extender `React.ComponentProps<"button">` hereda los atributos nativos y ARIA.
- Variantes como unión, nunca booleanos combinables.
- Callbacks con datos del dominio (`onRedeem(rewardId)`), no eventos crudos si el padre no los necesita.
- Composición con `children` antes que props de configuración (`title`, `headerIcon`, `footer`…).
- Combobox, menú, diálogo y hojas: usá las primitivas de shadcn, no los reimplementes.

## Hooks propios
- Se justifican si usan otros hooks y encapsulan lógica con estado reutilizable (`useMerchantFilters`, `useLocation`, `useAccountRegresiva`).
- Una función que no usa hooks es una función (`formatDistance`, `toStampCardVM`).
- Un hook comparte lógica, no estado: dos componentes con `useLocation()` piden la ubicación dos veces si no se comparte por Context o por la caché de TanStack Query.

## DTO → view model
```ts
// features/merchants/model/merchant.mapper.ts
const distance = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 });

export function toMerchantCardVM(dto: MerchantDTO): MerchantCardVM {
  return {
    id: dto.id,
    name: dto.name,
    distance: dto.distanceMeters < 1000 ? `${dto.distanceMeters} m` : `${distance.format(dto.distanceMeters / 1000)} km`,
    score: dto.reviewCount < 3 ? "Nuevo" : dto.score.toFixed(1),   // docs/design.md: menos de 3 reseñas dice "Nuevo"
  };
}
```
Desacoplá cuando varias pantallas consumen el mismo DTO con necesidades distintas. Para un CRUD simple alcanza con el DTO tipado.

## Organización por features
```
apps/web/src/
├── app/                  # rutas, providers, layout
├── features/
│   └── merchants/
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
