# packages/shared

Esquemas Zod y tipos compartidos entre la API y la web: formularios, cuerpos de pedidos, listas cerradas (tipos de comercio, etiquetas). Lo que se valida en el formulario es exactamente lo que valida la API, y la web tipa sus llamadas con estos mismos esquemas (ADR 0011). Los nombres van en inglés según GLOSSARY.md.

También exporta constantes que la API y la web tienen que compartir, como `webPaths`: las rutas de la web a las que apuntan los enlaces de los mails (`/verificar-email`, `/recuperar-contrasena`, `/definir-contrasena`).

Se crea en la fase 1 de docs/plans/2026-11-30_project-foundation.md.
