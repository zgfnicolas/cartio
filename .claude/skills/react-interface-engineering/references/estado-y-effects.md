# Estado, datos del servidor y Effects

## Estado en la URL (React Router)
```tsx
// Filtros del listado: compartibles, sobreviven al refresh y al botón Atrás
const FiltrosSchema = z.object({
  tipo: z.enum(TIPOS_COMERCIO).optional(),            // de packages/shared
  abierto: z.coerce.boolean().optional(),
  vista: z.enum(["lista", "mapa"]).default("lista"),
});

export function useFiltrosComercios() {
  const [params, setParams] = useSearchParams();
  const filtros = FiltrosSchema.catch({ vista: "lista" }).parse(Object.fromEntries(params)); // la URL es input externo
  const cambiar = (cambios: Partial<z.infer<typeof FiltrosSchema>>) =>
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(cambios)) v === undefined ? p.delete(k) : p.set(k, String(v));
      return p;
    });
  return { filtros, cambiar };
}
```
- El paso de un wizard también va en la URL (`?paso=2`), así Atrás funciona.
- Navegación con `<Link>`, nunca con `navigate()` dentro de un `onClick` para algo que es un enlace.

## Datos del servidor (TanStack Query)
```ts
// features/comercios/api/queries.ts
export const comerciosKeys = {
  todos: ["comercios"] as const,
  lista: (f: Filtros) => [...comerciosKeys.todos, "lista", f] as const,
  ficha: (id: string) => [...comerciosKeys.todos, "ficha", id] as const,
};

export function useComercios(filtros: Filtros) {
  return useQuery({
    queryKey: comerciosKeys.lista(filtros),
    queryFn: ({ signal }) => api.GET("/api/v1/comercios", { params: { query: filtros }, signal }).then(unwrap),
    placeholderData: keepPreviousData,   // al cambiar un filtro, no vaciar la lista
  });
}
```
```ts
// Mutación: invalidar lo que cambió, no todo
export function usePedirCanje() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (recompensaId: string) => api.POST("/api/v1/canjes", { body: { recompensaId } }).then(unwrap),
    onSuccess: () => qc.invalidateQueries({ queryKey: cartonesKeys.todos }),
  });
}
```
- Claves de query en una fábrica por feature. Toda variable de la query va en la clave.
- `unwrap` convierte un error de `openapi-fetch` en un `Error` con el `code` del problem+json, para mostrar el mensaje correcto.
- Pasá el `signal` de la query: si el usuario cambia de pantalla, el pedido se cancela.
- Datos del servidor nunca copiados a `useState` ni a un store.
- Render puede tardar hasta un minuto en despertar la API (ADR 0005): el estado de carga tiene que decir algo útil después de unos segundos ("Estamos despertando el servidor…").

## ¿Necesito un Effect?
| Situación | Solución |
|---|---|
| Valor calculable desde props o state | Calcularlo en el render |
| Respuesta a un toque o un envío | Handler |
| Resetear estado cuando cambia la entidad | `key`: `<EditorPlato key={platoId} />` |
| Fuente externa (online, media query, `localStorage`) | `useSyncExternalStore` |
| Datos del servidor | TanStack Query |
| Medir layout antes de pintar | `useLayoutEffect` |
| Leer el último valor de una prop dentro de un Effect sin reejecutarlo | `useEffectEvent` |
| Cámara, Leaflet, geolocalización, timers | `useEffect` con cleanup |

```tsx
// Lector de QR: la cámara se libera siempre, aunque el usuario salga a mitad
useEffect(() => {
  if (!permitido) return;                      // la cámara se pide solo después de explicar para qué (regla web.md)
  const lector = crearLector(videoRef.current!);
  const alLeer = (texto: unknown) => onLeido(TokenQrSchema.safeParse(texto));   // validar lo leído
  lector.on("leido", alLeer);
  void lector.iniciar();
  return () => { lector.off("leido", alLeer); void lector.detener(); };
}, [permitido]);
```
```tsx
// Callback que no debe reiniciar el mapa cuando cambia
const alSeleccionar = useEffectEvent((id: string) => onSeleccionar(id));
useEffect(() => {
  const mapa = L.map(contenedorRef.current!);
  mapa.on("popupopen", (e) => alSeleccionar(e.popup.options.className ?? ""));
  return () => mapa.remove();
}, []);
```
- Strict Mode monta, desmonta y vuelve a montar en desarrollo: si algo se rompe al ejecutarse dos veces, le falta el cleanup.
- Un Effect que hace `setState` en cadena casi siempre es estado derivado mal modelado.

## Context
- Primero props y composición (`children`).
- Un Context por responsabilidad (`SesionContext`, `ComercioActivoContext`), nunca un `GlobalContext`.
- React 19: `<SesionContext value={sesion}>` como provider y `use(SesionContext)`.
- Si el valor cambia seguido y lo leen muchos componentes, separá estado y dispatch en dos contexts.
- El access token no va en Context ni en ningún storage: vive en el módulo del cliente HTTP (memoria).
