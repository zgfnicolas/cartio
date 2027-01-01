/**
 * Bloque JSON-LD (#449). Es un bloque de datos, no un script que se ejecute, así que la CSP no lo
 * alcanza. `<` va escapado: el nombre y la descripción los escribe el comercio y no pueden cerrar
 * la etiqueta.
 */
export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replaceAll('<', '\\u003c') }}
    />
  );
}
