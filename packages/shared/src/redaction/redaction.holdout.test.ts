// Conjunto aparte, escrito DESPUÉS de ajustar los detectores y sin tocarlos para que pasen (#322):
// mide cuánto generaliza la anonimización fuera de las frases con las que se desarrolló. Los casos
// que fallan hoy se dejan marcados con `known`: son los límites documentados, no un olvido.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { redact, type RedactionKind } from './index.ts';

type HoldoutCase = {
  text: string;
  pii?: ReadonlyArray<{ value: string; kind: RedactionKind }>;
  /** Límite conocido: hoy no se resuelve y queda escrito. */
  known?: string;
};

const positives: readonly HoldoutCase[] = [
  {
    text: 'Mi tel es 3794-123456 por si quieren llamar',
    pii: [{ value: '3794-123456', kind: 'phone' }],
  },
  {
    text: 'Llamá al 0379 154 123456 y preguntá',
    pii: [{ value: '0379 154 123456', kind: 'phone' }],
  },
  {
    text: 'Escribime por wsp al 379 4 56 78 90',
    pii: [{ value: '379 4 56 78 90', kind: 'phone' }],
  },
  { text: 'WhatsApp: +54 379 4 123456', pii: [{ value: '+54 379 4 123456', kind: 'phone' }] },
  { text: 'Mi DNI es 35.123.456, anótenlo', pii: [{ value: '35.123.456', kind: 'document' }] },
  { text: 'Instagram: juanperez, ahí subo las fotos', pii: [{ value: 'juanperez', kind: 'user' }] },
  {
    text: 'Soy la hija de Marta Gómez, la dueña anterior',
    pii: [
      { value: 'Marta', kind: 'name' },
      { value: 'Gómez', kind: 'name' },
    ],
  },
  { text: 'El mozo era Joaquín, un capo', pii: [{ value: 'Joaquín', kind: 'name' }] },
  { text: 'Nos atendió una chica que se llamaba Brenda', pii: [{ value: 'Brenda', kind: 'name' }] },
  {
    text: 'Tarjeta 4111111111111111 por si piden seña',
    pii: [{ value: '4111111111111111', kind: 'card' }],
  },
  {
    text: 'Mandame un mail a ceci.diaz@gmail.com',
    pii: [{ value: 'ceci.diaz@gmail.com', kind: 'email' }],
  },
  {
    text: 'Mis datos: pedro@gmail.com / 11 4455 6677',
    pii: [
      { value: 'pedro@gmail.com', kind: 'email' },
      { value: '11 4455 6677', kind: 'phone' },
    ],
  },
  {
    text: 'Mirá el menú en https://elfogon.com.ar/menu?x=1',
    pii: [{ value: 'https://elfogon.com.ar/menu?x=1', kind: 'link' }],
  },
  {
    text: 'Vivo en Pellegrini 1234, a dos cuadras',
    pii: [{ value: 'Pellegrini 1234', kind: 'address' }],
  },
  {
    text: 'mi mail: j.perez at gmail dot com',
    pii: [{ value: 'j.perez at gmail dot com', kind: 'email' }],
    known: 'ofuscación con "at" y "dot" sin paréntesis',
  },
  {
    text: 'Mi correo es juanperez@gmail',
    pii: [{ value: 'juanperez@gmail', kind: 'email' }],
    known: 'mail sin dominio de primer nivel',
  },
  {
    text: 'Vivo por Av. Libertad al 1200',
    pii: [{ value: 'Libertad al 1200', kind: 'address' }],
    known: 'dirección con "al" entre la calle y el número',
  },
  {
    text: 'Mi documento es treinta y cinco millones ciento veintitrés mil',
    pii: [{ value: 'treinta y cinco millones', kind: 'document' }],
    known: 'número escrito con letras',
  },
  {
    text: 'La moza, Ximena, fue un amor',
    pii: [{ value: 'Ximena', kind: 'name' }],
    known: 'nombre fuera de la lista de nombres comunes',
  },
];

const negatives: readonly HoldoutCase[] = [
  { text: 'Tarjeta terminada en 1234, pagamos todo junto' },
  { text: 'Mi número de socio es 123456' },
  { text: 'Atiende al 100% de la capacidad los sábados' },
  { text: 'Costó 1500 y algo, 3500 con la propina' },
  { text: 'Abierto de 8 a 22, y los domingos de 10 a 14' },
  { text: 'Código postal 3400, centro de Corrientes' },
  { text: 'Llamen al mozo si necesitan algo más' },
  { text: 'El teléfono estaba ocupado todo el rato' },
  { text: 'Pedimos 12 empanadas y 2 gaseosas de 1,5 litros' },
  { text: 'Hay 4 sucursales y todas abren a las 8:30' },
  { text: 'Quedamos a las 21 y la mesa ya estaba lista' },
  { text: 'Sumamos 3 puntos más en la tarjeta de sellos' },
  { text: 'Pagué 1.200 de propina sobre una cuenta de 14.800' },
  { text: 'Fuimos del 10 al 15 de diciembre, casi todos los días' },
  {
    text: 'Pedido número 4412-3456',
    known: 'un número de pedido con "número" delante se lee como teléfono local',
  },
  {
    text: 'Roberto Carlos sonaba de fondo, muy buena música',
    known: 'un nombre famoso que no es una persona de la reseña',
  },
];

describe('anonimización fuera de las frases de desarrollo', () => {
  it('mide el recall y los falsos positivos sin ajustar los detectores', () => {
    const missed: string[] = [];
    let found = 0;
    let total = 0;
    for (const item of positives) {
      const output = redact(item.text).text;
      for (const pii of item.pii ?? []) {
        total += 1;
        if (output.includes(pii.value))
          missed.push(`${item.known ? '[conocido] ' : ''}${pii.kind}: "${item.text}"`);
        else found += 1;
      }
    }
    const falsePositives = negatives.flatMap((item) => {
      const result = redact(item.text);
      return result.redacted
        ? [`${item.known ? '[conocido] ' : ''}"${item.text}" -> "${result.text}"`]
        : [];
    });
    console.log(
      `Recall fuera de muestra: ${((found / total) * 100).toFixed(1)} % (${found} de ${total})`,
    );
    console.log(
      `Falsos positivos fuera de muestra: ${falsePositives.length} de ${negatives.length}`,
    );
    for (const line of [...missed, ...falsePositives]) console.log(`  ${line}`);

    // Un piso para que un empeoramiento general falle aunque cada límite conocido siga igual. El
    // conjunto es chico (21 datos), así que el porcentaje tiene mucho margen de error.
    assert.ok(found / total >= 0.7, `recall fuera de muestra ${found}/${total}`);

    // Lo que no es un límite conocido tiene que andar: un fallo nuevo acá es una regresión.
    const unexpectedMisses = missed.filter((line) => !line.startsWith('[conocido]'));
    const unexpectedFalse = falsePositives.filter((line) => !line.startsWith('[conocido]'));
    assert.deepEqual(unexpectedMisses, [], 'datos personales que se escaparon');
    assert.deepEqual(unexpectedFalse, [], 'frases limpias que se modificaron');
  });

  it('los límites conocidos siguen siendo límites (si uno se arregla, hay que sacarlo de la lista)', () => {
    for (const item of [...positives, ...negatives].filter((entry) => entry.known)) {
      const result = redact(item.text);
      const stillMissed = (item.pii ?? []).some((pii) => result.text.includes(pii.value));
      const stillFalse = !item.pii && result.redacted;
      assert.ok(stillMissed || stillFalse, `ya se resuelve, quitar "known": "${item.text}"`);
    }
  });
});
