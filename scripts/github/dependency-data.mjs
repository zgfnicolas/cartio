// Dependencias indispensables entre los tickets del MVP (spec #119, plan
// docs/plans/119-decouple-ticket-dependencies.md). Es la tabla del plan como datos: la aplica
// sync-dependencies.mjs.
//
// Criterio: un ticket queda bloqueado solo si usa código que escribe el otro.
// - Los datos para probar salen de los fixtures de #33, no del endpoint que los crea.
// - La forma de una respuesta sale del esquema Zod en packages/shared, que escribe el primero
//   que lo necesita; la web trabaja con MSW sobre ese esquema y no espera a la API.

/** Ticket → tickets que lo bloquean. Todo ticket del MVP aparece, aunque no tenga bloqueos. */
export const DEPENDENCIES = {
  // Spec 1 · base
  28: [],
  29: [28],
  30: [29],
  31: [30],
  32: [30],
  33: [30],
  34: [32],
  // Spec 2 · cuentas y autenticación
  35: [33, 34, 39],
  36: [33, 39],
  37: [35, 36],
  38: [33, 34, 39],
  39: [32],
  40: [33, 34, 39],
  41: [33, 39],
  // Spec 3 · comercios y menú
  42: [38],
  43: [33, 39],
  44: [34, 43],
  45: [33, 39],
  46: [33, 39],
  47: [45],
  48: [42],
  49: [33, 39],
  // Spec 4 · sellos y Modo caja
  50: [33, 39],
  51: [33, 39],
  52: [51],
  53: [33, 39],
  54: [33, 39],
  // Spec 5 · recompensas y canjes
  55: [33, 39],
  56: [33, 39],
  57: [56],
  58: [57],
  59: [41, 48, 57],
  // Spec 6 · reseñas y moderación
  60: [33, 39],
  61: [60],
  62: [34, 60],
  63: [60],
  64: [60],
  65: [60],
  66: [53, 65],
  // Spec 7 · favoritos y métricas
  67: [33, 39],
  68: [33, 39],
  // Spec 8 · web base y cuenta
  69: [28],
  70: [69],
  71: [69],
  72: [70, 71],
  73: [70, 71],
  74: [70, 71],
  // Spec 9 · web de descubrimiento y ficha
  75: [70, 71],
  76: [70, 71],
  77: [76],
  78: [75],
  // Spec 10 · web del cliente
  79: [70, 71],
  80: [70, 71],
  81: [70, 71],
  82: [81],
  83: [77],
  84: [77],
  // Spec 11 · web del comercio y administración
  85: [70, 71],
  86: [85],
  87: [85],
  88: [85],
  89: [85],
  90: [85],
  91: [85],
  92: [70, 71],
  93: [92],
  // Spec 12 · mapa y cercanía
  94: [33],
  95: [75],
  96: [33],
  97: [70, 71],
  98: [97],
  // Spec 13 · asistente de IA
  99: [33],
  100: [99],
  101: [100],
  102: [70, 71],
  103: [101],
  // Spec 14 · cierre de la demo
  104: [99],
  105: [33],
  106: [31],
  107: [84, 93, 97, 101, 102, 104],
  108: [106, 107],
};

/**
 * Alcance que suman algunos tickets para que los demás no dependan entre sí. Se agrega al
 * cuerpo del issue como una sección propia, una sola vez.
 * @type {Record<number, string[]>}
 */
export const SCOPE_ADDITIONS = {
  33: [
    'Fixtures de prueba: funciones que insertan directo en la base usuarios (con rol), comercios, membresías, productos, visitas y sellos, para que ningún módulo necesite el endpoint de otro para testearse.',
    'Un helper que arma una sesión de prueba (access token firmado con la configuración de test) para llamar a rutas protegidas.',
  ],
  34: [
    'Adaptador de Storage (URLs firmadas de Supabase Storage), además del de mails. Lo usan el perfil con foto (#40), las imágenes del comercio (#44) y las fotos de reseñas (#62), sin depender entre sí.',
  ],
  39: [
    'Pasa a la base: depende solo de la base transversal (#32).',
    'Incluye el núcleo de auth que usan los demás tickets: hash de contraseñas (argon2id), firma y verificación del access token, y los middlewares requireAuth, requireRole y requireMembership.',
    'Registro (#35), login (#36) y recuperación (#38) usan este núcleo en lugar de definirlo.',
  ],
};

export const SCOPE_HEADING = '## Alcance sumado por el desacople (2026-12-01)';
export const BLOCKED_HEADING = '## Blocked by';
export const NOT_BLOCKED = '- Ninguno (se puede empezar ya)';
