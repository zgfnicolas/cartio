# Suspense, errores, performance, seguridad y tests

## Suspense y Error Boundaries
- `<Suspense>` funciona con fuentes compatibles: `lazy()`, `use(promise)` o `useSuspenseQuery`. Envolver un `useQuery` común no lo hace suspendible.
- Boundaries por unidad de significado (el cartón, el mapa, el chat del asistente), con un skeleton de la geometría final.
- `startTransition`/`useTransition` para que un cambio de filtro no reemplace la lista visible por un fallback.
- Error Boundary en cada ruta y alrededor de los widgets aislables (mapa, asistente). Si falla el mapa, la lista sigue funcionando.

```tsx
<ErrorBoundary FallbackComponent={MapUnavailable} onReset={() => qc.resetQueries({ queryKey: merchantsKeys.all })}>
  <Suspense fallback={<MapSkeleton />}><MerchantsMap /></Suspense>
</ErrorBoundary>
```
- El `error.tsx` de cada segmento de `app/` cubre los errores del render de la ruta; `not-found.tsx`, el 404.
- Los Error Boundaries no capturan errores de handlers ni de mutaciones: esos se muestran con el estado de la mutación.
- Los errores esperables (validación, 404, 403, conflictos de RN) son UI, no excepciones.

## Performance
- Diagnosticá en este orden: red y datos (cascadas de queries) → bundle → frecuencia de render → cálculos caros → DOM → memoización. Medí con React DevTools Profiler y el panel Performance.
- Con React Compiler activo, el código nuevo va sin `useMemo`/`useCallback`/`memo` manuales, salvo necesidad medida. Si el Compiler no está configurado, proponerlo es un cambio de tooling.
- `useDeferredValue` para filtrar la lista mientras se escribe en la búsqueda.
- Listas largas (menús grandes, reseñas): paginar desde la API; virtualizar solo si se midió el problema.
- `next/dynamic` (con `ssr: false` si usa el navegador) para lo pesado que no hace falta al entrar: el mapa (Leaflet), el lector de QR, el panel del comercio. Detalle en `web-rendering-performance`.

## Seguridad en el cliente
- El texto interpolado lo escapa React. `dangerouslySetInnerHTML` solo con HTML sanitizado (DOMPurify u otro, que es dependencia nueva). La respuesta del asistente de IA se muestra como texto o como markdown con un renderer seguro, nunca como HTML crudo.
- URLs dinámicas (sitio web del comercio, enlace a Google Maps): validá el protocolo (`https:`); los redirects internos (`?volver=`) solo a rutas propias.
- Access token solo en memoria; refresh en cookie `HttpOnly` que el JS nunca ve. Nada sensible en `localStorage`.
- `NEXT_PUBLIC_*` es público: ninguna clave de Groq, Supabase ni Mailjet en la web.
- Logs y reportes de error sin tokens, contraseñas, emails ni la ubicación del usuario.

## Tests
| Nivel | Qué | Herramienta |
|---|---|---|
| Unitario | Mappers, reducers, validaciones, formatters, cálculo de "abierto ahora" | Vitest |
| Componente | Render por estado, teclado y toque, formularios, errores del servidor | Vitest + Testing Library + user-event + MSW |
| E2E | Registro y login, sumar un sello, canjear, reseñar | Playwright (dependencia nueva: requiere confirmación) |

```tsx
test("rn11 muestra el conflicto y conserva lo escrito", async () => {
  server.use(http.post("/api/v1/reviews", () =>
    HttpResponse.json({ title: "Ya hay una reseña para esta visita", status: 409, code: "CONFLICT" },
      { status: 409, headers: { "content-type": "application/problem+json" } })));
  const user = userEvent.setup();
  render(<ReviewForm visitId="v1" />, { wrapper: WithProviders });

  await user.type(screen.getByLabelText(/contanos cómo te fue/i), "Muy rico");
  await user.click(screen.getByRole("button", { name: /publicar reseña/i }));

  expect(await screen.findByRole("alert")).toHaveTextContent(/ya hay una reseña/i);
  expect(screen.getByLabelText(/contanos cómo te fue/i)).toHaveValue("Muy rico");
});
```
- Queries por prioridad: `getByRole` con `name` → `getByLabelText` → `getByText` → `getByTestId` como último recurso.
- Asincronía con `findBy*`/`waitFor`, nunca con `setTimeout`.
- Mockeá solo la red (MSW). No mockees hooks propios ni componentes hijos.
- Los tests de reglas citan la RN en el nombre (AGENTS.md).

## Antipatrones
Mutar durante el render · estado derivado sincronizado con Effects · datos del servidor copiados a `useState` o a un store · filtros, vista o paso fuera de la URL · `fetch` suelto (salvo la subida a la URL firmada de Storage, ver `.agents/rules/web.md`) o en un Effect · Effects para reaccionar a toques · silenciar `exhaustive-deps` · Effects sin cleanup (cámara que queda prendida) · resetear con Effects en vez de `key` · componentes definidos dentro de componentes · índices como `key` · booleanos contradictorios en props · `forwardRef` en código nuevo · reimplementar diálogos o combobox · memoización ritual con el Compiler activo · lazy loading de lo que se ve al entrar · Error Boundary como manejo de errores de mutaciones · formularios que pierden lo escrito · UI optimista en sellos o canjes · HTML de la IA sin sanitizar · tokens en `localStorage` · secretos en `NEXT_PUBLIC_*` · Server Actions · la UI como autorización · tests de implementación · `data-testid` como primera opción · imports internos entre features.

## Definition of Done
- **Estado:** cada dato con un dueño; derivados calculados; estado navegable en la URL; datos del servidor en TanStack Query.
- **Datos externos:** validados en el borde.
- **Estados:** carga, vacío y error en cada pantalla y lista.
- **Componentes:** render puro; definidos a nivel de módulo; `key` estables; props con uniones; Effects solo para sistemas externos y con cleanup.
- **Formularios:** RHF + Zod compartido; conservan lo escrito ante errores; la API valida de nuevo.
- **Accesibilidad:** semántica nativa, teclado, foco, nombres accesibles y live regions (`ux-laws-react`).
- **Seguridad:** sin secretos en el bundle; HTML externo sanitizado; token solo en memoria.
- **Calidad:** tests de comportamiento de lo crítico; `npm test`, `npm run lint` y `npm run typecheck` en verde.
