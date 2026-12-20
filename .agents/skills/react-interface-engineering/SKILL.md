---
name: react-interface-engineering
description: Ingeniería de interfaces React 19 + TypeScript en la PWA de Cartio (apps/web, Next.js App Router como frontend puro) — render puro, dónde vive cada estado (local, URL con search params, servidor con TanStack Query y el cliente tipado de src/lib, global solo si hace falta), Effects correctos con cleanup, formularios con React Hook Form y los esquemas Zod de packages/shared, composición y APIs de componentes con uniones discriminadas, organización por features, Suspense y Error Boundaries, React Compiler, seguridad del cliente (token en memoria, nada de secretos ni storage sensible) y tests de comportamiento con Vitest, Testing Library y MSW. Usala siempre que crees o refactorices componentes, hooks, formularios, pantallas, manejo de estado o llamadas a la API desde la web, aunque el pedido solo diga "pantalla", "useEffect" o "no se actualiza".
---

# Ingeniería de interfaces con React

Adaptada a Cartio. Si algo choca con `AGENTS.md`, `.agents/rules/web.md`, `docs/design.md` o `docs/adr/`, mandan esos.

**Prioridades:** correctitud → accesibilidad → predictibilidad → mantenibilidad → UX → performance → simplicidad.

## 0. Contexto fijo
| Tema | Cartio |
|---|---|
| Entorno | Next.js App Router en Vercel, solo frontend (ADR 0013): rutas por carpetas de `app/`; pantallas con sesión y lo que usa el navegador como Client Components; el servidor solo arma `generateMetadata` de la ficha. La API vive en `/api/v1` por rewrite |
| Datos del servidor | TanStack Query + el cliente propio de `src/lib/`, tipado con los esquemas de `packages/shared` (ADR 0011); nada de `fetch` suelto, salvo la subida a la URL firmada de Storage (`.agents/rules/web.md`) |
| Formularios | React Hook Form + `@hookform/resolvers` + esquemas Zod de `packages/shared` |
| UI | shadcn/ui en `src/components/ui/` con el estilo de docs/design.md (skill `tailwind-shadcn-design-system`) |
| Auth | Access token en memoria; ante un 401, un solo refresh compartido (ADR 0004; `identity-sessions-authorization`) |
| Textos | Español rioplatense, de vos, sin emojis |

## 1. Reglas duras
- Render puro: sin `fetch`, storage, timers ni analytics durante el render; props y state inmutables.
- Un dueño por dato. Lo que se puede derivar se calcula en el render, no se sincroniza con un Effect.
- Effects solo para sincronizar con algo externo (cámara del lector de QR, Leaflet, geolocalización, suscripciones), siempre con cleanup. Las acciones del usuario van en handlers.
- `eslint-plugin-react-hooks` recomendado sin desactivar reglas; `exhaustive-deps` no se silencia.
- Componentes definidos a nivel de módulo; `key` estable (el id, nunca el índice en listas que cambian).
- Estados imposibles excluidos por tipos: uniones discriminadas, `variant` en vez de booleanos combinables.
- Datos externos (respuestas, URL, `localStorage`, el texto que lee el escáner de QR) entran como `unknown` y se validan.
- Cada lista y pantalla tiene estado de carga, vacío y error (regla web.md).
- La UI no es autorización: ocultar un botón es UX; la API decide.
- Sin secretos en el bundle (solo `NEXT_PUBLIC_*`, que es público); Server Actions solo en formularios públicos sin sesión: `/sumar-comercio` y los de contraseña (ADR 0014); `dangerouslySetInnerHTML` solo con HTML sanitizado.

## 2. Dónde vive cada estado
| Tipo | Ejemplo en Cartio | Dónde |
|---|---|---|
| Derivado | Sellos que faltan, comercios filtrados, "Abierto ahora" | Calculado en el render |
| Efímero de UI | Hoja abierta, chip presionado, borrador de un campo | `useState` en el componente que lo usa |
| Local complejo | Formulario de reseña en 3 pasos, flujo de canje | `useReducer` con una unión de acciones |
| Navegable o compartible | Filtros, vista Lista/Mapa, pestaña, página | URL (`useSearchParams` de `next/navigation`, dentro de un `<Suspense>`), validada al leer |
| Del servidor | Comercios, menú, cartones, canjes, reseñas | TanStack Query |
| Profundo y estable | Sesión (usuario, rol), membresía del comercio activo | Context, uno por responsabilidad |
| Preferencia no sensible que sobrevive al refresh | Última vista elegida | `localStorage` vía `useSyncExternalStore`, validado al leer |

Antes de un `useState`: ¿se puede derivar? ¿ya existe en otro lado? ¿debería estar en la URL? ¿es estado del servidor? Un store global (Zustand u otro) es una dependencia nueva y se justifica solo con estado de cliente compartido entre árboles lejanos.

## 3. Referencias
| Archivo | Cuándo |
|---|---|
| [references/state-and-effects.md](references/state-and-effects.md) | URL con `next/navigation`, TanStack Query (queries, mutations, invalidación), Effects con cleanup, `useSyncExternalStore`, `useEffectEvent`, Context |
| [references/forms-and-components.md](references/forms-and-components.md) | React Hook Form + Zod, errores del servidor, UI optimista, APIs de componentes, hooks propios, DTO → view model, estructura por features |
| [references/quality.md](references/quality.md) | Suspense y Error Boundaries, performance y Compiler, seguridad del cliente, tests con Vitest + Testing Library + MSW, antipatrones, Definition of Done |

Skills relacionadas: `ux-laws-react`, `tailwind-shadcn-design-system`, `semantic-html-seo-a11y`, `web-rendering-performance`, `typescript-engineering`, `api-engineering`.
