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
