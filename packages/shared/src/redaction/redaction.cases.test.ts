// Conjunto etiquetado de la anonimización (#322): frases con datos personales (`pii`: lo que no
// puede quedar en la salida) y frases sin ellos (negativas: tienen que salir idénticas). Es la
// medida de recall y de falsos positivos; ver `redaction.test.ts`.
import { isValidCuit, type RedactionKind } from './index.ts';

export type LabeledCase = {
  text: string;
  pii?: ReadonlyArray<{ value: string; kind: RedactionKind }>;
  /** Pedazos del texto que tienen que seguir ahí (no se tacha de más). */
  keep?: readonly string[];
  exceptions?: readonly string[];
};

/** Un CUIT/CUIL con su dígito verificador correcto, a partir del prefijo y los 8 dígitos. */
function cuit(prefix: string, body: string, separator = '-'): string {
  for (let check = 0; check <= 9; check += 1) {
    if (isValidCuit(`${prefix}${body}${check}`)) {
      return [prefix, body, String(check)].join(separator);
    }
  }
  throw new Error(`Sin dígito verificador para ${prefix}${body}`);
}

function fromValues(
  kind: RedactionKind,
  values: readonly string[],
  templates: readonly string[],
): LabeledCase[] {
  return values.map((value, index) => {
    const template = templates[index % templates.length] ?? '{}';
    return { text: template.replace('{}', value), pii: [{ value, kind }] };
  });
}

const phones = fromValues(
  'phone',
  [
    '+54 9 11 5555-1234',
    '+5491155551234',
    '011 5555-1234',
    '(011) 5555 1234',
    '11 5555 1234',
    '11-5555-1234',
    '11.5555.1234',
    '0379 4 123456',
    '379-4123456',
    '(0379) 15-412-3456',
    '3794 12-3456',
    '+54 379 412-3456',
    '54 9 379 4123456',
    '379 4 123456',
    '11-5O55-1234',
    '+54 9 3794 12-3456',
  ],
  [
    'Llamen al {} para reservar mesa',
    'Mi cel es {}, escribime si querés más datos',
    'Contacto: {}',
    'Pasame tu número, el mío es {}.',
  ],
);

const localPhones: LabeledCase[] = [
  { text: 'Mi cel 5555-1234, llamame', pii: [{ value: '5555-1234', kind: 'phone' }] },
  { text: 'Whatsapp 4123456 por cualquier cosa', pii: [{ value: '4123456', kind: 'phone' }] },
  { text: 'El teléfono es 4412-3456', pii: [{ value: '4412-3456', kind: 'phone' }] },
];

const emails = fromValues(
  'email',
  [
    'juan.perez@gmail.com',
    'maria_g@hotmail.com.ar',
    'info@elfogon.com.ar',
    'lucia.fernandez88@yahoo.com.ar',
    'SOFIA@GMAIL.COM',
    'carlos_ruiz@outlook.com',
    'juan arroba gmail punto com',
    'pedro(at)gmail(dot)com',
    'ana [at] gmail [dot] com',
    'mati.gomez+resenas@proton.me',
    'marcos arroba hotmail punto com punto ar',
  ],
  ['Escribime a {} y te paso fotos', 'Mi mail es {}.', 'Para consultas: {}'],
);

const documents: LabeledCase[] = [
  ...fromValues(
    'document',
    ['35.123.456', '28.555.123', '41.987.654'],
    ['Me pidieron el {} para registrarme', 'Mi documento: {}'],
  ),
  { text: 'Mi DNI 35123456 no lo aceptaron', pii: [{ value: '35123456', kind: 'document' }] },
  { text: 'DNI: 28.555.123, por si hace falta', pii: [{ value: '28.555.123', kind: 'document' }] },
  { text: 'D.N.I. 30.222.333', pii: [{ value: '30.222.333', kind: 'document' }] },
  { text: 'documento 40111222', pii: [{ value: '40111222', kind: 'document' }] },
  ...[
    cuit('20', '35123456'),
    cuit('27', '35123456'),
    cuit('30', '71234567'),
    cuit('23', '28555123', ' '),
    cuit('20', '30222333', ''),
    cuit('33', '70123456'),
  ].map((value, index): LabeledCase => ({
    text: ['La factura sale a nombre de CUIT {}', 'CUIL {}', 'Mi {} para la factura'][
      index % 3
    ]!.replace('{}', value),
    pii: [{ value, kind: 'document' }],
  })),
];

const cards = fromValues(
  'card',
  [
    '4111 1111 1111 1111',
    '4012 8888 8888 1881',
    '5555 5555 5555 4444',
    '5105 1051 0510 5100',
    '378282246310005',
    '3714 496353 98431',
    '6011 1111 1111 1117',
    '4111-1111-1111-1111',
    '4222222222222',
    '5200 8282 8282 8210',
  ],
  ['Pagué con la tarjeta {} y anduvo bien', 'Me pidieron los datos: {}'],
);

const links = fromValues(
  'link',
  [
    'https://instagram.com/lacasadelamilanesa',
    'www.parrillaelfogon.com.ar',
    'instagram.com/mi_cuenta',
    'bit.ly/3xYzAbc',
    'http://wa.me/5491155551234',
    'facebook.com/profile.php?id=123',
    'tinyurl.com/abcd',
    'www.google.com',
    'https://maps.app/xyz123',
    'tiktok.com/@juancho',
  ],
  ['Mirá las fotos en {}', 'Más info en {} si querés', 'Seguinos: {}'],
);

const users = fromValues(
  'user',
  ['@juanperez23', '@la.moza_corrientes', '@mari_g', '@parrilla.elfogon'],
  ['Seguime en {}', 'Mi usuario es {}!', 'Etiquetame, soy {}'],
);

const labeledUsers: LabeledCase[] = [
  { text: 'Mi ig: juanperez23', pii: [{ value: 'juanperez23', kind: 'user' }] },
  { text: 'insta: @mari_g', pii: [{ value: 'mari_g', kind: 'user' }] },
  { text: 'IG = lamoza_ctes por si querés', pii: [{ value: 'lamoza_ctes', kind: 'user' }] },
  { text: 'Facebook: juan.perez.55', pii: [{ value: 'juan.perez.55', kind: 'user' }] },
];

const addresses: LabeledCase[] = [
  {
    text: 'Vivo en San Martín 1234 y vengo siempre',
    pii: [{ value: 'San Martín 1234', kind: 'address' }],
  },
  { text: 'Vivo en calle Salta 456 piso 3', pii: [{ value: 'Salta 456', kind: 'address' }] },
  { text: 'Mi casa queda en Av. Belgrano 850', pii: [{ value: 'Belgrano 850', kind: 'address' }] },
  { text: 'Mi domicilio es Junín 1500 depto 4B', pii: [{ value: 'Junín 1500', kind: 'address' }] },
  { text: 'Entreguen en Pellegrini 320', pii: [{ value: 'Pellegrini 320', kind: 'address' }] },
  {
    text: 'Vivimos en la calle Carlos Pellegrini 1250',
    pii: [{ value: 'Pellegrini 1250', kind: 'address' }],
  },
  { text: 'Mi dirección: Mendoza 742', pii: [{ value: 'Mendoza 742', kind: 'address' }] },
  {
    text: 'Vivo en la calle san juan 99, ahí cerca',
    pii: [{ value: 'san juan 99', kind: 'address' }],
  },
];

const names: LabeledCase[] = [
  { text: 'Me atendió Marcelo y fue muy amable', pii: [{ value: 'Marcelo', kind: 'name' }] },
  { text: 'La moza Lucía nos trajo todo rápido', pii: [{ value: 'Lucía', kind: 'name' }] },
  { text: 'Pregunten por Roberto, es un genio', pii: [{ value: 'Roberto', kind: 'name' }] },
  { text: 'Gracias a Facundo por la atención', pii: [{ value: 'Facundo', kind: 'name' }] },
  { text: 'Soy Carolina y vengo seguido', pii: [{ value: 'Carolina', kind: 'name' }] },
  {
    text: 'El mozo Esteban Giménez nos recomendó la milanesa',
    pii: [
      { value: 'Esteban', kind: 'name' },
      { value: 'Giménez', kind: 'name' },
    ],
  },
  { text: 'Me atendió martín, un capo', pii: [{ value: 'martín', kind: 'name' }] },
  { text: 'La encargada se llama Silvia', pii: [{ value: 'Silvia', kind: 'name' }] },
  {
    text: 'Juan Pérez me recomendó el lugar',
    pii: [
      { value: 'Juan', kind: 'name' },
      { value: 'Pérez', kind: 'name' },
    ],
  },
  { text: 'Fui con mi amigo Matías y pedimos pizza', pii: [{ value: 'Matías', kind: 'name' }] },
  { text: 'Con Ana comimos de maravilla', pii: [{ value: 'Ana', kind: 'name' }] },
  {
    text: 'Valentina Gómez dejó la mejor reseña',
    pii: [
      { value: 'Valentina', kind: 'name' },
      { value: 'Gómez', kind: 'name' },
    ],
  },
  { text: 'Nos atendió Rosa, la dueña', pii: [{ value: 'Rosa', kind: 'name' }] },
  { text: 'Pidan por Luz que explica todo', pii: [{ value: 'Luz', kind: 'name' }] },
  { text: 'Me llamo Nicolás y recomiendo el lugar', pii: [{ value: 'Nicolás', kind: 'name' }] },
  {
    text: 'Mi nombre es Gabriela Romero',
    pii: [
      { value: 'Gabriela', kind: 'name' },
      { value: 'Romero', kind: 'name' },
    ],
  },
  { text: 'El dueño, Hernán, nos saludó', pii: [{ value: 'Hernán', kind: 'name' }] },
  { text: 'Hablen con Cecilia para los eventos', pii: [{ value: 'Cecilia', kind: 'name' }] },
  {
    text: 'Fuimos con Pablo y su mujer, Natalia',
    pii: [
      { value: 'Pablo', kind: 'name' },
      { value: 'Natalia', kind: 'name' },
    ],
  },
  { text: 'Atendida por Mariana, excelente', pii: [{ value: 'Mariana', kind: 'name' }] },
];

const combined: LabeledCase[] = [
  {
    text: 'Me atendió Marcelo, escribime a marce.g@gmail.com o al 11-5555-1234',
    pii: [
      { value: 'Marcelo', kind: 'name' },
      { value: 'marce.g@gmail.com', kind: 'email' },
      { value: '11-5555-1234', kind: 'phone' },
    ],
  },
  {
    text: 'Soy Lucas, mi insta: lucas.ctes y mi cel es 379-4123456',
    pii: [
      { value: 'lucas.ctes', kind: 'user' },
      { value: '379-4123456', kind: 'phone' },
    ],
  },
  {
    text: 'Vivo en Salta 456. Mi DNI 35123456 y mi mail es ana@gmail.com',
    pii: [
      { value: 'Salta 456', kind: 'address' },
      { value: '35123456', kind: 'document' },
      { value: 'ana@gmail.com', kind: 'email' },
    ],
  },
  {
    text: 'Pagué con 4111 1111 1111 1111 y me facturaron a www.mifactura.com.ar',
    pii: [
      { value: '4111 1111 1111 1111', kind: 'card' },
      { value: 'www.mifactura.com.ar', kind: 'link' },
    ],
  },
];

/** Frases con datos personales. */
export const positiveCases: readonly LabeledCase[] = [
  ...phones,
  ...localPhones,
  ...emails,
  ...documents,
  ...cards,
  ...links,
  ...users,
  ...labeledUsers,
  ...addresses,
  ...names,
  ...combined,
];

const clean = (text: string, exceptions?: readonly string[]): LabeledCase => ({
  text,
  ...(exceptions && { exceptions }),
});

/** Frases sin datos personales: tienen que salir idénticas (R7). */
export const negativeCases: readonly LabeledCase[] = [
  // Precios, horarios, cantidades y medidas.
  clean('La milanesa sale $15.000 y está buenísima'),
  clean('Pagamos 25.000 entre cuatro'),
  clean('Un combo de 2 hamburguesas con papas por 18.500'),
  clean('Café con medialunas por $2.500'),
  clean('El precio ronda los 12.000-15.000'),
  clean('Salió $ 15.000 por persona'),
  clean('18.500,50 el total con la propina'),
  clean('Cobran 1.500 pesos el cubierto'),
  clean('Abren de 9 a 18 hs'),
  clean('Cierran los lunes y los domingos a las 21:30'),
  clean('Llegamos a las 20:45 y ya había lugar'),
  clean('Reservamos para 6 personas a las 21'),
  clean('Pedimos 3 pizzas y 2 cervezas'),
  clean('El plato pesa 1500 g y alcanza para dos'),
  clean('Esperamos 45 minutos por la mesa'),
  clean('Queda a 3 km del centro'),
  clean('Estuve 2 veces por semana todo el mes'),
  clean('Mesa 12, silla 3, al lado de la ventana'),
  clean('Puntaje 4,5 de 5, merece 5 de 5'),
  clean('Fuimos el 12/05/2026 y estuvo lleno'),
  clean('El local está en la planta baja, local 5'),
  clean('Código 1234 para el baño'),
  clean('Número 5 del ranking de la zona'),
  clean('Serie de 3 postres por 9.900'),
  clean('Pagamos con 3 tarjetas distintas'),
  clean('Son 20 minutos a pie desde la plaza'),
  clean('Abonamos 4.800 por el menú ejecutivo'),
  clean('Cuesta alrededor de 7.500 cada uno'),
  clean('Promo 2x1 de lunes a jueves'),
  clean('Pedí la opción 3 del menú'),
  // Lugares y direcciones públicas, sin disparador personal.
  clean('Queda a dos cuadras de la plaza 25 de Mayo'),
  clean('Está en la esquina de Junín y Salta'),
  clean('Calle muy transitada, queda en el centro'),
  clean('Sobre la costanera, con vista al río'),
  clean('Se llega desde el puente General Belgrano'),
  clean('Vivo en Corrientes y vengo 2 veces por semana'),
  clean('Vivo cerca, a cinco cuadras'),
  clean('Vengo de Santiago del Estero cada tanto'),
  clean('Entreguen en la mesa del fondo'),
  // Nombres que no son personas.
  clean('Fuimos a Don Julio y estuvo bien', ['Don Julio']),
  clean('Pizzería Antonio tiene la mejor muzzarella', ['Pizzería Antonio']),
  clean('Pedimos Milanesa Napolitana gigante'),
  clean('Probamos el Café Martínez de la esquina', ['Café Martínez']),
  clean('La Parrilla de Roberto no defrauda', ['La Parrilla de Roberto']),
  clean('Paz y tranquilidad total'),
  clean('Luz tenue y música suave'),
  clean('Sol de mañana en la terraza'),
  clean('Julio fue un mes lleno de gente'),
  clean('Rosa de los vientos, un clásico'),
  clean('Franco y directo: muy rico todo'),
  clean('Clara explicación del mozo sobre los cortes'),
  clean('Excelente atención y comida rica'),
  clean('Gracias a todos por la buena onda'),
  clean('Gracias a Dios encontramos mesa'),
  clean('Soy celíaco y tienen opciones sin TACC'),
  clean('Soy de Corrientes y siempre vuelvo'),
  clean('Me atendió el dueño y fue muy amable'),
  clean('Nos atendió una moza muy simpática'),
  clean('Pregunten por el menú del día'),
  clean('Hablen con el encargado si hay demoras'),
  clean('La encargada nos acomodó enseguida'),
  clean('El mozo sabía todo del menú'),
  clean('Pidan el lomito, vale la pena'),
  clean('Mateo Café tiene buen ambiente', ['Mateo Café']),
  // Texto cotidiano de una reseña.
  clean('Todo muy rico, volvería sin dudas'),
  clean('La atención fue rápida y el ambiente muy lindo'),
  clean('Llamé tres veces y nunca atendieron'),
  clean('El wifi anda bien, la clave está en la caja'),
  clean('Los precios son razonables para la zona'),
  clean('Volvería con amigos y con la familia'),
  clean('La comida llegó caliente y a tiempo'),
  clean('Recomiendo el helado de dulce de leche granizado'),
  clean('El café de especialidad es una joya'),
  clean('Las empanadas de carne cortada a cuchillo, impecables'),
  clean('Buen lugar para ir con chicos, tiene juegos'),
  clean('Hay estacionamiento propio y es gratis'),
  clean('Aceptan transferencia, débito y crédito'),
  clean('El baño impecable, todo muy limpio'),
  clean('Pedimos delivery y llegó en menos de media hora'),
  clean('Ideal para una cita o para trabajar con la compu'),
  clean('Las porciones son generosas y el precio justo'),
  clean('Tiene opciones veganas y sin gluten'),
  clean('Lo mejor de la zona, sin duda alguna'),
  clean('Un poco ruidoso a la noche pero la comida lo vale'),
  clean('Mi plato favorito es la chipa recién hecha'),
  clean('Fuimos un domingo al mediodía y había espera'),
  clean('El postre del día estaba espectacular'),
  clean('Cinco estrellas para la torta de la casa'),
  clean('Volvimos al mes siguiente y seguía igual de bueno'),
  clean('No tiene wifi pero el café lo compensa'),
  clean('La terraza es un lujo cuando hace calor'),
  clean('Se paga solo en efectivo, ojo'),
  clean('Atienden hasta tarde los fines de semana'),
  clean('Una experiencia para repetir'),
  clean('El servicio fue amable aunque un poco lento'),
  clean('Las medialunas son de manteca y se notan'),
  clean('Abrieron hace poco y ya está muy bueno'),
  clean('Se puede reservar por la web'),
  clean('Hay promo de cerveza artesanal los jueves'),
  clean('Nos sentaron rápido y pedimos de todo'),
  clean('El menú es corto pero todo está bien hecho'),
  clean('Pedimos para llevar y estaba bien embalado'),
  clean('Vale cada peso'),
  clean('Se nota que cuidan la calidad'),
  clean('Mucha gente a la hora del almuerzo'),
  clean('Música en vivo los viernes'),
  clean('Cuentan con silla para bebés'),
  clean('Repetiría el combo familiar'),
  clean('El jugo de naranja es exprimido en el momento'),
  clean('Un clásico de la ciudad'),
];

export const allCases = [...positiveCases, ...negativeCases];
