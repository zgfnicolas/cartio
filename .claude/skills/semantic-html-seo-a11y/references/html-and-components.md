# HTML semántico y componentes accesibles

## Landmarks
```tsx
// app/layout.tsx (dentro de <body>)
<>
  <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50">
    Saltar al contenido
  </a>
  <header>{/* logo y cuenta */}</header>
  <nav aria-label="Principal">{/* Explorar, Mis sellos, Asistente, Cuenta */}</nav>
  <main id="content" tabIndex={-1}>
    {children}
  </main>
</>
```
- Un `<main>`. Varias `<nav>`, cada una con un `aria-label` distinto.
- `<section>` es una región solo si tiene nombre accesible (`aria-labelledby`); no la uses solo para el layout.
- `<article>` para unidades independientes: una reseña, una tarjeta de comercio.
- La barra inferior de navegación del celular es una `<nav>`, con `aria-current="page"` en la pestaña activa.

## Headings
- Un `<h1>` por pantalla, que describe la pantalla ("Cerca tuyo", "Café Martínez", "Mis sellos").
- Jerarquía por estructura, no por tamaño: el tamaño lo dan los estilos de docs/design.md.
- Los componentes reutilizables reciben el nivel por prop (`<MerchantCard nivelTitle={2} />`).

## Enlaces y botones
```tsx
<Link href={`/comercios/${slug}`}>Ver ficha de {name}</Link>      {/* navega (next/link) */}
<button type="button" onClick={openFilters}>Filtros</button>        {/* ejecuta */}
```
- Nunca `div` con `onClick` ni un `<button>` que navega.
- Texto que se entiende fuera de contexto ("Ver menú de Café Martínez"); si hay muchos "Ver ficha", completalos con texto `sr-only`.
- "Cómo llegar" abre Google Maps en otra app o pestaña: indicalo ("Cómo llegar (abre Google Maps)").
- `tabIndex` solo `0` (widget propio) o `-1` (destino de foco); nunca positivo.
- Orden del DOM = orden visual = orden del foco.

## Formularios
```tsx
<form noValidate onSubmit={onSubmit}>
  {errors.length > 0 && (
    <div role="alert" tabIndex={-1} ref={resumenRef}>
      <h2>Revisá {errors.length} campos</h2>
      <ul>{errors.map((e) => <li key={e.field}><a href={`#${e.field}`}>{e.message}</a></li>)}</ul>
    </div>
  )}
  <label htmlFor="email">Email</label>
  <p id="email-ayuda" className="text-sm text-ink-muted">Te mandamos un correo para verificarlo.</p>
  <input id="email" name="email" type="email" autoComplete="email" required
         aria-invalid={!!error || undefined}
         aria-describedby={error ? "email-ayuda email-error" : "email-ayuda"} />
  {error && <p id="email-error" className="text-sm text-error">{error}</p>}
</form>
```
- Etiqueta visible y persistente; obligatoriedad con `required` más texto visible.
- Radios y checkboxes agrupados con `<fieldset>` + `<legend>` (el puntaje de la reseña, los servicios del comercio).
- `type`, `inputMode` y `autoComplete` correctos (teclado del celular); en el login, pegar permitido.

## Componentes interactivos y ARIA
- Antes de ARIA, ¿existe el nativo? `<button>`, `<details>`/`<summary>`, `<dialog>`, `popover`, `<select>`.
- Diálogos y hojas: primitivas de shadcn (título asociado, foco inicial adentro, Esc, retorno del foco, fondo inerte).
- Tabs Lista/Mapa: patrón de tabs (flechas para moverse, `aria-selected`), o dos links si cada vista tiene su URL (`?view=map`). Preferí los links: Atrás funciona.
- Chips de filtro: `<button aria-pressed>`.
- Estados ARIA sincronizados con el estado real (`aria-expanded`, `aria-pressed`, `aria-current`).
- Nunca `aria-hidden="true"` sobre algo que recibe foco; para sacar un área de la interacción, `inert`.
- Nada de overlays de accesibilidad ("widgets de un clic"): no arreglan el código.

## Live regions
```tsx
<div role="status" className="sr-only">{stampMessage}</div>   {/* siempre montado; cambia el texto */}
```
- `role="status"` para confirmaciones ("Sumaste un sello"); `role="alert"` solo para errores urgentes.
- No anuncies cada tic de la cuenta regresiva del QR: un aviso cuando faltan 10 segundos y otro cuando vence.
- La respuesta en streaming del asistente: anunciá cuando termina, no cada fragmento.

## Cambios de ruta (navegación del cliente)
```tsx
'use client';
export function useScreenFocus() {
  const h1Ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    h1Ref.current?.focus();          // el h1 lleva tabIndex={-1}
  }, []);
  return h1Ref;
}
```
En Next.js el `<title>` lo pone la API `metadata` de cada `page.tsx` (o `generateMetadata`): no lo cambies a mano con `document.title`. El foco no se mueve solo al navegar del lado del cliente: cada pantalla lo lleva a su `h1`.
