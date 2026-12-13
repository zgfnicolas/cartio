// Textos del seed de demo (#104): fragmentos de reseñas que el generador combina según el tipo
// de comercio y el puntaje, títulos, respuestas del dueño, motivos de denuncia y preguntas al
// asistente. Todo inventado, en español rioplatense. Es lo que lee el asistente (RN-30), así que
// los platos fuertes tienen frases propias y concretas.
// Marcadores: {item} = nombre del plato en minúscula; {merchant} = nombre del comercio;
// {name} = nombre de pila de quien reseña.

import type { MerchantTypeSlug } from './merchants.ts';

/** 1 = muy mala … 5 = excelente. */
export type Score = 1 | 2 | 3 | 4 | 5;
type ByScore = Record<Score, readonly string[]>;

export const openings: Record<MerchantTypeSlug, ByScore> = {
  restaurant: {
    5: [
      'Fuimos un sábado a la noche con amigos y salimos encantados.',
      'De los mejores lugares para comer en Corrientes, sin dudas.',
      'Festejamos el cumpleaños de mi vieja acá y fue un acierto total.',
      'Hace rato que no comía tan bien en el centro.',
    ],
    4: [
      'Muy buena experiencia en general, volvería.',
      'Cenamos en pareja un jueves y la pasamos bien.',
      'Lugar recomendable, con algún detalle para mejorar.',
      'Fuimos con la familia un domingo al mediodía y comimos rico.',
    ],
    3: [
      'Estuvo bien, aunque esperaba un poco más por lo que me habían contado.',
      'Ni fu ni fa: comida correcta y nada que me haya sorprendido.',
      'Fuimos un viernes y estaba lleno, se notó en el servicio.',
    ],
    2: [
      'La verdad, me decepcionó bastante.',
      'Fuimos por recomendación y no estuvo a la altura.',
      'Esperaba mucho más, sobre todo por los precios.',
    ],
    1: ['Muy mala experiencia, no vuelvo.', 'Una lástima, de lo peor que probé en el centro.'],
  },
  cafe: {
    5: [
      'Mi lugar fijo para desayunar antes de la facu, nunca falla.',
      'El mejor café que tomé en Corrientes, y probé varios.',
      'Ideal para ir a trabajar con la compu un rato: tranquilo, con enchufes y buen wifi.',
      'Paso todas las mañanas antes de entrar a la oficina y siempre me atienden con una sonrisa.',
    ],
    4: [
      'Muy lindo lugar para merendar.',
      'Buen café y buena atención, de los que vale la pena.',
      'Fui a desayunar un domingo y estuvo muy bien.',
      'Cómodo para charlar un rato con amigas.',
    ],
    3: [
      'Correcto para un café al paso, sin mucho más.',
      'El lugar está lindo, pero el café es del montón.',
      'A la tarde se llena y cuesta conseguir mesa.',
    ],
    2: [
      'Fui a merendar y salí con ganas de ir a otro lado.',
      'El café llegó tibio y tardaron mucho.',
      'Bastante caro para lo que es.',
    ],
    1: ['Pésima atención y el café, quemado.', 'No lo recomiendo para nada.'],
  },
  ice_cream_shop: {
    5: [
      'El mejor helado de Corrientes, lo digo con conocimiento de causa.',
      'Después de la Costanera, parada obligatoria.',
      'Helado artesanal de verdad, se nota en cada cucharada.',
      'Los chicos ya no quieren ir a otra heladería.',
    ],
    4: [
      'Muy rico helado y buenas porciones.',
      'Fuimos después de cenar y estaba abierto, un golazo.',
      'Gustos originales y bien cremosos.',
    ],
    3: [
      'Helado rico, pero nada del otro mundo.',
      'Tienen pocos gustos de frutas para el calor que hace.',
      'Bien, aunque había una fila larguísima.',
    ],
    2: [
      'El helado estaba medio derretido y con cristales.',
      'Caro para la cantidad que te sirven.',
    ],
    1: ['El helado tenía gusto raro, lo tiramos.', 'Muy mala atención, no vuelvo.'],
  },
  fast_food: {
    5: [
      'Para comer rico y rápido, no hay con qué darle.',
      'Salimos del boliche muertos de hambre y nos salvó la noche.',
      'Pedimos delivery un domingo y llegó todo caliente y en tiempo.',
      'Relación precio-calidad imbatible.',
    ],
    4: [
      'Muy rico y abundante.',
      'Buen lugar para un almuerzo rápido entre semana.',
      'Lo pedimos para ver el partido y cumplió.',
    ],
    3: [
      'Zafa para salir del paso.',
      'Rico, pero tardaron más de lo que prometieron.',
      'Normal, como cualquier otro del rubro.',
    ],
    2: ['Llegó frío y con un faltante en el pedido.', 'Muy grasoso para mi gusto.'],
    1: ['Pedido equivocado y nadie se hizo cargo.', 'Malísimo, no lo pidan.'],
  },
  bakery: {
    5: [
      'La mejor panadería del barrio, pan calentito todas las mañanas.',
      'Compro acá desde que me mudé y nunca me falló.',
      'Las facturas son como las de antes, de esas que ya no se consiguen.',
      'Todo casero y se nota.',
    ],
    4: [
      'Buena panadería, siempre con cosas frescas.',
      'Muy ricas las cosas dulces, los precios están bien.',
      'Paso a la vuelta del trabajo y siempre encuentro algo rico.',
    ],
    3: [
      'Está bien, aunque a la tarde ya no queda mucho.',
      'Correcta, nada que destacar.',
      'Algunas cosas muy ricas y otras no tanto.',
    ],
    2: ['El pan estaba del día anterior.', 'Subieron mucho los precios y bajó la calidad.'],
    1: ['Me vendieron facturas viejas.', 'Atención muy mala.'],
  },
};

export const itemLines: ByScore = {
  5: [
    'Pedí {item} y fue lo mejor de la noche: impecable.',
    '{Item} es espectacular, de lo mejor que probé.',
    'Probamos {item} y quedamos fascinados.',
    'Lo que más me gustó fue {item}, perfecto de punto y de sabor.',
  ],
  4: [
    'Pedí {item} y estaba muy rico.',
    '{Item} muy bueno, bien servido.',
    'Probé {item} y cumplió con creces.',
  ],
  3: [
    'Pedí {item} y estaba bien, sin más.',
    '{Item} correcto, aunque le faltaba algo de sabor.',
    'Probé {item}: rico, pero un poco chico para el precio.',
  ],
  2: [
    'Pedí {item} y llegó frío.',
    '{Item} bastante flojo, no lo volvería a pedir.',
    'Probé {item} y estaba pasado.',
  ],
  1: ['{Item} incomible, lo dejé casi entero.', 'Pedí {item} y me trajeron otra cosa.'],
};

/** Frases propias de los platos fuertes, por clave de plato (`menus.ts`). */
export const signatureLines: Record<string, Partial<ByScore>> = {
  'asado-de-tira': {
    5: [
      'El asado de tira es el mejor que comí en Corrientes: dorado por fuera, jugoso por dentro y con ese gustito a leña de quebracho.',
      'Vinimos por el asado y no defraudó: tiernísimo, se cortaba con el tenedor.',
      'Si buscás un buen asado en el centro, es acá. La porción es enorme y el punto, perfecto.',
    ],
    4: [
      'El asado de tira muy rico y bien servido, aunque me tocó una tira un poco gorda.',
      'Buen asado, jugoso y con buen chimichurri.',
    ],
    3: ['El asado estaba bien, pero me lo trajeron más cocido de lo que pedí.'],
  },
  vacio: {
    5: [
      'El vacío es una manteca: jugoso, con la grasita crocante y un chimichurri casero buenísimo.',
    ],
    4: ['Muy buen vacío, tierno y bien sazonado.'],
  },
  'flat-white': {
    5: [
      'El flat white es el mejor de la ciudad: leche sedosa y un café con cuerpo, nada amargo.',
      'Tostan el café en el local y se nota: el flat white es una delicia.',
    ],
    4: ['Muy rico el flat white, bien cremoso.'],
  },
  'medialuna-manteca': {
    5: ['Las medialunas de manteca salen calentitas y se deshacen en la boca.'],
    4: ['Las medialunas, ricas y bien manteca.'],
  },
  'chipa-cuarto': {
    5: [
      'El chipá sale del horno a cada rato: crocante por fuera, con mucho queso y bien correntino.',
    ],
  },
  'chipa-soo': {
    5: ['El chipá so’o es una joya: masa crocante y un relleno de carne bien condimentado.'],
  },
  'chipa-guazu': {
    5: ['El chipá guazú es igual al de mi abuela: húmedo, con mucho choclo y queso derretido.'],
    4: ['Muy rico el chipá guazú, bien casero.'],
  },
  'guiso-mandioca': {
    5: ['El guiso de mandioca es abundante, caserito y con la carne que se deshace.'],
  },
  'surubi-parrilla': {
    5: ['El surubí a la parrilla, fresquísimo y en su punto, con una salsa criolla muy rica.'],
    3: ['El surubí estaba rico pero un poco seco.'],
  },
  'sorrentinos-surubi': {
    5: [
      'Los sorrentinos de surubí son únicos: masa finita y un relleno suave con la salsa de limón.',
    ],
  },
  'pizza-muzzarella': {
    5: ['La muzza de horno de barro es de las mejores: masa aireada y muzzarella a full.'],
    3: ['La muzzarella estaba bien, aunque la masa llegó algo cruda en el centro.'],
  },
  'lomito-completo': {
    5: ['El lomito completo es gigante, con el pan casero tostadito y la carne tierna.'],
  },
  'empanada-carne': {
    5: [
      'Las de carne cortada a cuchillo son de las mejores que probé: jugosas y bien condimentadas.',
    ],
  },
  cucurucho: {
    5: ['El dulce de leche granizado es una locura, y el cucurucho viene cargadísimo.'],
  },
};

export const serviceLines: ByScore = {
  5: [
    'La atención, un diez: súper amables y atentos todo el tiempo.',
    'Nos atendieron re bien, con muy buena onda.',
    'El servicio fue rápido y cálido.',
  ],
  4: [
    'Buena atención, aunque tardaron un poco con la cuenta.',
    'Atención amable y correcta.',
    'El servicio estuvo bien, se nota que les importa.',
  ],
  3: [
    'La atención fue un poco lenta.',
    'Tuvimos que pedir dos veces la carta.',
    'El servicio, normal.',
  ],
  2: ['Tardaron casi una hora y nadie avisó nada.', 'Atención poco amable.'],
  1: ['Nos atendieron de mala manera y nos fuimos sin postre.', 'El mozo ni nos miraba.'],
};

export const extraLines: ByScore = {
  5: [
    'El ambiente es muy lindo y los precios, razonables.',
    'Se nota la calidad de la materia prima.',
    'Todo impecable de limpieza.',
  ],
  4: ['Precios acordes a lo que ofrecen.', 'Lindo ambiente, ideal para ir en grupo.'],
  3: ['Los precios subieron bastante en el último tiempo.', 'El lugar es un poco ruidoso.'],
  2: ['El baño estaba sucio.', 'Los precios no se corresponden con la calidad.'],
  1: ['Encima nos cobraron de más.'],
};

export const closings: ByScore = {
  5: [
    'Volvería mil veces.',
    '¡Súper recomendable!',
    'Ya estoy pensando en volver.',
    'Diez puntos.',
  ],
  4: ['Seguro vuelvo.', 'Recomendable.', 'Vale la pena.'],
  3: ['Quizás le dé otra oportunidad.', 'Para salir del paso, está bien.'],
  2: ['No creo que vuelva.', 'Hay mejores opciones cerca.'],
  1: ['No vuelvo más.', 'No lo recomiendo.'],
};

export const titles: ByScore = {
  5: ['Imperdible', 'Excelente', 'Mi lugar favorito', 'Un diez', 'Lo mejor del centro'],
  4: ['Muy bueno', 'Recomendable', 'Buena experiencia', 'Rico y bien servido'],
  3: ['Correcto', 'Bien, sin más', 'Puede mejorar'],
  2: ['Decepcionante', 'No cumplió'],
  1: ['Muy malo', 'No vuelvo'],
};

/** Comentarios cortos para cada plato reseñado (máximo 280 caracteres). */
export const itemComments: ByScore = {
  5: ['Perfecto.', 'Volvería solo por esto.', 'Abundante y riquísimo.', 'El mejor de la carta.'],
  4: ['Muy rico.', 'Buena porción.', 'Recomendable.'],
  3: ['Correcto.', 'Le faltaba sal.', 'Algo chico.'],
  2: ['Llegó frío.', 'Flojo.'],
  1: ['Incomible.', 'No lo pidan.'],
};

/** Etiquetas libres de cada plato reseñado (máximo 30 caracteres cada una). */
export const itemTags: ByScore = {
  5: ['jugoso', 'abundante', 'casero', 'en su punto', 'muy fresco'],
  4: ['rico', 'bien servido', 'sabroso'],
  3: ['normal', 'chico'],
  2: ['frío', 'seco'],
  1: ['crudo', 'pasado'],
};

export const ownerReplies: ByScore = {
  5: [
    '¡Gracias, {name}! Nos alegra un montón que la hayas pasado bien. Te esperamos pronto.',
    '¡Muchas gracias por tu reseña, {name}! Es un gusto tenerte de vuelta siempre.',
    'Gracias por elegirnos, {name}. Le pasamos tus palabras a todo el equipo.',
  ],
  4: [
    '¡Gracias, {name}! Tomamos nota para que la próxima sea un diez.',
    'Gracias por venir y por tomarte el tiempo de escribir, {name}.',
  ],
  3: [
    'Gracias por tu comentario, {name}. Estamos trabajando para mejorar los tiempos de atención.',
    'Hola {name}, lamentamos que no haya sido la experiencia que esperabas. Ojalá nos des otra oportunidad.',
  ],
  2: [
    'Hola {name}, lamentamos mucho lo que pasó. Escribinos así lo resolvemos.',
    'Gracias por avisarnos, {name}. Ya lo hablamos con el equipo para que no se repita.',
  ],
  1: ['Hola {name}, lo sentimos muchísimo. Nos gustaría hablar con vos para entender qué pasó.'],
};

/** Motivos de denuncia (5 a 500 caracteres). */
export const flagReasons: readonly string[] = [
  'La reseña tiene insultos al personal.',
  'Menciona cosas que no pasaron ese día: ese plato no estaba en la carta.',
  'Parece escrita por la competencia, no describe una visita real.',
  'Incluye datos personales de una empleada.',
  'Es spam: promociona otro comercio.',
];

/** Motivo de la denuncia automática cuando se anula una visita con reseña (RN-25). */
export const VOIDED_VISIT_FLAG_REASON =
  'Visita anulada por el comercio: revisar la reseña asociada.';

/** Preguntas de ejemplo al asistente (historial de RN-31; el texto no se muestra a otros). */
export const assistantQuestions: readonly { question: string; answer: string }[] = [
  {
    question: '¿Dónde se come el mejor asado?',
    answer:
      'Te recomiendo Parrilla El Fogón: su asado de tira tiene muy buenas reseñas y está en Junín 1290.',
  },
  {
    question: 'Quiero un café de especialidad cerca de la peatonal',
    answer:
      'Café Aurora y Tostado Café de Especialidad están a pocas cuadras y tienen muy buen puntaje.',
  },
  {
    question: '¿Qué heladería tiene sabores de frutas del litoral?',
    answer: 'Heladería Costanera y Frutos del Iberá Helados tienen gustos de frutas de la región.',
  },
  {
    question: 'Algo vegano para almorzar rápido',
    answer: 'En Verde Wraps y Bowls tenés el bowl de quinoa y el wrap de falafel, los dos veganos.',
  },
  {
    question: '¿Dónde compro chipá recién hecho?',
    answer: 'Chipería Mbaracayá hornea chipá a toda hora; es de las mejor puntuadas.',
  },
];
