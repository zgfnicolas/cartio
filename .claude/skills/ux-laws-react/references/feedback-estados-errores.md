# Feedback, estados, errores y permisos

## Acuse y rendimiento percibido (Doherty → INP)
- INP ≤ 200 ms (p75); LCP ≤ 2,5 s; CLS ≤ 0,1, medidos en celulares de gama media.
- Acuse inmediato: el botón cambia de estado en el mismo frame ("Canjeando…" + `aria-busy`), aunque la operación tarde.
- La región live existe desde el primer render; si se monta junto con el mensaje, el lector de pantalla no la anuncia.

```tsx
<p role="status" aria-live="polite" className="text-sm text-exito">
  {canje.isSuccess ? "Listo, mostrale este código al local" : ""}
</p>
{canje.isError && (
  <p role="alert" className="text-sm text-error">
    {mensajeDeError(canje.error)} <button type="button" className="underline" onClick={() => canje.reset()}>Reintentar</button>
  </p>
)}
```

## Qué indicador de carga usar
| Duración esperada | Indicador |
|---|---|
| Menos de ~300 ms | Ninguno: un spinner que parpadea se siente más lento |
| ~0,3 a 2 s | Skeleton con la forma real (sin CLS) o spinner diferido |
| Más de 2 s, conocida | Progreso real (subida de fotos de la reseña) |
| API dormida (hasta un minuto) | Mensaje honesto después de unos segundos ("Estamos despertando el servidor, puede tardar un minuto") y la posibilidad de esperar o volver |
| Respuesta del asistente | Streaming del texto apenas llega (RNF-04: menos de 3 s para empezar) y botón para cortar |

```ts
export function usePendienteDiferido(pendiente: boolean, ms = 300) {
  const [mostrar, setMostrar] = useState(false);
  useEffect(() => {
    if (!pendiente) { setMostrar(false); return; }
    const t = setTimeout(() => setMostrar(true), ms);
    return () => clearTimeout(t);
  }, [pendiente, ms]);
  return mostrar;
}
```
El progreso refleja el estado real. Una animación para aparentar velocidad está prohibida.

## Estados de datos (todos, siempre)
- Cargando (skeleton con la geometría final).
- Éxito.
- Vacío de primer uso: enseña y guía ("Todavía no sumaste sellos").
- Sin resultados por filtros: ofrece limpiarlos ("No encontramos asado cerca tuyo todavía. Probá sacar un filtro").
- Error: qué pasó y qué hacer, nunca solo "Error".
- Parcial: el mapa falló pero la lista no.
- Desactualizado: refetch en curso, con los datos viejos visibles (`keepPreviousData`).

## Formularios
- Etiqueta visible siempre (el placeholder es un ejemplo, no la etiqueta); `autoComplete` correcto (`email`, `current-password`, `new-password`, `one-time-code`) e `inputMode` adecuado.
- Validar al salir del campo o al enviar, no en cada tecla. Al enviar con errores, foco en el primer campo con error.
- El botón de envío queda habilitado y se muestra qué falta.
- El mensaje dice cómo arreglarlo ("Tiene que tener al menos 10 caracteres"), sin culpar.
- No pedir dos veces lo mismo en un flujo (WCAG 3.3.7).
- Permitir pegar en contraseñas y códigos (WCAG 3.3.8).

## Acciones destructivas
| Riesgo | Patrón | Ejemplo |
|---|---|---|
| Reversible | Ejecutar + "Deshacer" en un toast con tiempo suficiente + baja lógica en el servidor | Sacar un plato del menú (`disponible = false`) |
| Irreversible, impacto acotado | Diálogo con el verbo explícito y el foco inicial en Cancelar | "Cancelar canje" |
| Irreversible, alto impacto | Confirmación tipeada + explicación de las consecuencias | Quitar a un empleado, borrar la cuenta |

Un toast que desaparece nunca es el único lugar de algo crítico (WCAG 2.2.1): repetilo en la pantalla.

## Permisos de cámara y ubicación
1. **Antes del pedido del navegador**, una pantalla propia que explica para qué: "Usamos la cámara solo para leer el QR del local" o "Con tu ubicación te mostramos los comercios cerca tuyo".
2. Botón primario para seguir y uno secundario para "Ahora no".
3. **Si dice que no**, hay alternativa: el cliente muestra su QR en la caja en vez de escanear (HU en docs/prd.md); el listado funciona sin distancia.
4. Si el permiso quedó bloqueado, se explica cómo habilitarlo en el navegador, sin insistir en cada pantalla.

## Motivación y cierre (goal gradient, peak-end)
- Cartón: "7 de 10" + "Te faltan 3 para el café gratis". El progreso nunca arranca inflado.
- Wizard de la reseña: "Paso 2 de 3"; el paso vive en la URL; al cambiar de paso, el foco va al encabezado del paso.
- Pico: el sello nuevo pasa de punteado a `lima` con un rebote de 200 ms (sin movimiento si el usuario lo pidió) y se anuncia: "Sumaste un sello en Café Martínez. Te faltan 2".
- Cierre del canje: qué pasó ("Canje entregado"), el comprobante (comercio, recompensa, hora) y qué sigue ("Empezaste un cartón nuevo").
- Borrador de la reseña guardado solo ("Borrador guardado hace 1 min") para retomarla, sin presionar.
