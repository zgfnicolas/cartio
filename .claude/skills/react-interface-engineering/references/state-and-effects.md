# Estado, datos del servidor y Effects

## Estado en la URL (`next/navigation`)
```tsx
// Filtros del listado: compartibles, sobreviven al refresh y al botón Atrás
const FiltersSchema = z.object({
  type: z.enum(MERCHANT_TYPES).optional(),            // de packages/shared
  open: z.coerce.boolean().optional(),
  view: z.enum(["list", "map"]).default("list"),
});

// Client Component: useSearchParams obliga a un <Suspense> arriba (ADR 0013)
export function useMerchantFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const filters = FiltersSchema.catch({ view: "list" }).parse(Object.fromEntries(params)); // la URL es input externo
  const change = (changes: Partial<z.infer<typeof FiltersSchema>>) => {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) v === undefined ? p.delete(k) : p.set(k, String(v));
    router.replace(`${pathname}?${p}`, { scroll: false });
  };
  return { filters, change };
}
```
- El paso de un wizard también va en la URL (`?step=2`), así Atrás funciona.
- Navegación con `<Link>` de `next/link`, nunca con `navigate()` dentro de un `onClick` para algo que es un enlace.

## Datos del servidor (TanStack Query)
```ts
// features/merchants/api/queries.ts
export const merchantsKeys = {
  all: ["merchants"] as const,
  list: (f: Filters) => [...merchantsKeys.all, "list", f] as const,
  detail: (id: string) => [...merchantsKeys.all, "detail", id] as const,
};

export function useMerchants(filters: Filters) {
  return useQuery({
    queryKey: merchantsKeys.list(filters),
    queryFn: ({ signal }) => api.get("/api/v1/merchants", { query: filters, response: MerchantListSchema, signal }),
    placeholderData: keepPreviousData,   // al cambiar un filtro, no vaciar la lista
  });
}
```
```ts
// Mutación: invalidar lo que cambió, no todo
export function useRequestRedemption() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (rewardId: string) => api.post("/api/v1/redemptions", { body: { rewardId }, request: CreateRedemptionBody, response: RedemptionSchema }),
    onSuccess: () => qc.invalidateQueries({ queryKey: stampCardsKeys.all }),
  });
}
```
- Claves de query en una fábrica por feature. Toda variable de la query va en la clave.
- `api` (src/lib/) valida el body y la respuesta con los esquemas de `packages/shared` (ADR 0011). Ante un problem+json, lanza un `ApiError` con el `code`, para mostrar el mensaje correcto.
- Pasá el `signal` de la query: si el usuario cambia de pantalla, el pedido se cancela.
- Datos del servidor nunca copiados a `useState` ni a un store.
- Render puede tardar hasta un minuto en despertar la API (ADR 0005): el estado de carga tiene que decir algo útil después de unos segundos ("Estamos despertando el servidor…").

## ¿Necesito un Effect?
| Situación | Solución |
|---|---|
| Valor calculable desde props o state | Calcularlo en el render |
| Respuesta a un toque o un envío | Handler |
| Resetear estado cuando cambia la entidad | `key`: `<EditorMenuItem key={menuItemId} />` |
| Fuente externa (online, media query, `localStorage`) | `useSyncExternalStore` |
| Datos del servidor | TanStack Query |
| Medir layout antes de pintar | `useLayoutEffect` |
| Leer el último valor de una prop dentro de un Effect sin reejecutarlo | `useEffectEvent` |
| Cámara, Leaflet, geolocalización, timers | `useEffect` con cleanup |

```tsx
// Lector de QR: la cámara se libera siempre, aunque el usuario salga a mitad
useEffect(() => {
  if (!allowed) return;                      // la cámara se pide solo después de explicar para qué (regla web.md)
  const scanner = createScanner(videoRef.current!);
  const handleRead = (text: unknown) => onRead(QrTokenSchema.safeParse(text));   // validar lo leído
  scanner.on("read", handleRead);
  void scanner.start();
  return () => { scanner.off("read", handleRead); void scanner.stop(); };
}, [allowed]);
```
```tsx
// Callback que no debe reiniciar el mapa cuando cambia
const handleSelect = useEffectEvent((id: string) => onSelect(id));
useEffect(() => {
  const map = L.map(containerRef.current!);
  map.on("popupopen", (e) => handleSelect(e.popup.options.className ?? ""));
  return () => map.remove();
}, []);
```
- Strict Mode monta, desmonta y vuelve a montar en desarrollo: si algo se rompe al ejecutarse dos veces, le falta el cleanup.
- Un Effect que hace `setState` en cadena casi siempre es estado derivado mal modelado.

## Context
- Primero props y composición (`children`).
- Un Context por responsabilidad (`SessionContext`, `ActiveMerchantContext`), nunca un `GlobalContext`.
- React 19: `<SessionContext value={session}>` como provider y `use(SessionContext)`.
- Si el valor cambia seguido y lo leen muchos componentes, separá estado y dispatch en dos contexts.
- El access token no va en Context ni en ningún storage: vive en el módulo del cliente HTTP (memoria).
