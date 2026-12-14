# 7. Sellos con QR de un solo uso, sin QR impreso

Fecha: 2026-11-27
Estado: Aceptada

## Contexto
El cliente suma sellos por visita, con dos métodos: mostrando su QR o escaneando el QR del local. Un QR impreso o fijo en pantalla permite sumar sellos sin comprar.

## Opciones consideradas
1. QR rotativo en una pantalla del local, que aparece al cobrar y es de un solo uso
2. QR impreso más un PIN que dicta o carga el empleado
3. QR rotativo siempre visible (TOTP cada 30 s)

## Decisión
Los dos QR son tokens firmados por el servidor, de un solo uso, que vencen a los 60 s. El del local aparece en una tablet o celular del mostrador solo cuando el empleado toca "Cobrar con sello", y además exige que el cliente esté a menos de 150 m.

## Motivos
- Cada QR equivale a una compra; una foto o captura no sirve.
- El empleado solo toca un botón, sin dictar ni tipear códigos.

## Consecuencias
- (+) Los sellos no se pueden falsificar sin la participación del local.
- (−) El local necesita una pantalla en el mostrador para el método B.
- (−) El método B necesita permiso de ubicación; sin él, se ofrece el método A.

## Nota (2026-11-30)
Cambian los nombres (GLOSSARY.md):
- "método A" pasa a ser el **QR del cliente**;
- "método B" pasa a ser el **QR del comercio**;
- "local" se reemplaza por "comercio".

Además:
- **Renovación:** los dos QR se renuevan cada 30 s, con tokens que siguen venciendo a los 60 s.
- **Modo caja:** la pantalla del mostrador consulta cada 2 s si el QR del comercio ya se usó.
- **Geocerca:** se acepta a 150 m o menos, y se rechaza con una precisión de ubicación peor que 100 m (RN-04).
