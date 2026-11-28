# HTML semántico y componentes accesibles

## Landmarks
```tsx
// app/Layout.tsx
<>
  <a href="#contenido" className="sr-only focus:not-sr-only focus:fixed focus:start-2 focus:top-2 focus:z-50">
    Saltar al contenido
  </a>
  <header>{/* logo y cuenta */}</header>
  <nav aria-label="Principal">{/* Explorar, Mis sellos, Asistente, Cuenta */}</nav>
  <main id="contenido" tabIndex={-1}>
    <Outlet />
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
- Los componentes reutilizables reciben el nivel por prop (`<TarjetaComercio nivelTitulo={2} />`).

## Enlaces y botones
```tsx
<Link to={`/comercios/${slug}`}>Ver ficha de {nombre}</Link>        {/* navega */}
<button type="button" onClick={abrirFiltros}>Filtros</button>        {/* ejecuta */}
```
- Nunca `div` con `onClick` ni un `<button>` que navega.
- Texto que se entiende fuera de contexto ("Ver menú de Café Martínez"); si hay muchos "Ver ficha", completalos con texto `sr-only`.
- "Cómo llegar" abre Google Maps en otra app o pestaña: indicalo ("Cómo llegar (abre Google Maps)").
- `tabIndex` solo `0` (widget propio) o `-1` (destino de foco); nunca positivo.
- Orden del DOM = orden visual = orden del foco.

## Formularios
```tsx
<form noValidate onSubmit={onSubmit}>
  {errores.length > 0 && (
    <div role="alert" tabIndex={-1} ref={resumenRef}>
      <h2>Revisá {errores.length} campos</h2>
      <ul>{errores.map((e) => <li key={e.campo}><a href={`#${e.campo}`}>{e.mensaje}</a></li>)}</ul>
    </div>
  )}
  <label htmlFor="email">Email</label>
  <p id="email-ayuda" className="text-sm text-tinta-suave">Te mandamos un correo para verificarlo.</p>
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
- Tabs Lista/Mapa: patrón de tabs (flechas para moverse, `aria-selected`), o dos links si cada vista tiene su URL (`?vista=mapa`). Preferí los links: Atrás funciona.
- Chips de filtro: `<button aria-pressed>`.
- Estados ARIA sincronizados con el estado real (`aria-expanded`, `aria-pressed`, `aria-current`).
- Nunca `aria-hidden="true"` sobre algo que recibe foco; para sacar un área de la interacción, `inert`.
- Nada de overlays de accesibilidad ("widgets de un clic"): no arreglan el código.

## Live regions
```tsx
<div role="status" className="sr-only">{mensajeSello}</div>   {/* siempre montado; cambia el texto */}
```
- `role="status"` para confirmaciones ("Sumaste un sello"); `role="alert"` solo para errores urgentes.
- No anuncies cada tic de la cuenta regresiva del QR: un aviso cuando faltan 10 segundos y otro cuando vence.
- La respuesta en streaming del asistente: anunciá cuando termina, no cada fragmento.

## Cambios de ruta (SPA)
```tsx
export function usePantalla(titulo: string) {
  const h1Ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    document.title = `${titulo} · cartio`;
    h1Ref.current?.focus();          // el h1 lleva tabIndex={-1}
  }, [titulo]);
  return h1Ref;
}
```
React Router no mueve el foco ni cambia el título solo: cada pantalla lo hace. Si el router del proyecto ya trae un mecanismo (`handle` + un componente de título), usá ese.
