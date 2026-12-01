// Datos del tablero de GitHub de Cartio: etiquetas, milestones, campos del proyecto y la
// tabla de relleno de los issues. Es la tabla del plan docs/plans/120-project-board-labels-milestones.md
// como datos, sin lógica: la usa sync-board.mjs.

export const REPO = { owner: 'zgfnicolas', name: 'cartio' };

/** Proyecto de usuario que se reutiliza (spec #119). */
export const PROJECT = { owner: 'zgfnicolas', number: 2, title: 'Cartio' };

export const MVP_MILESTONE = 'v0.2.0 · MVP';

/** @type {{ title: string, description: string, dueOn: string | null }[]} */
export const MILESTONES = [
  {
    title: MVP_MILESTONE,
    description:
      'Las tres semanas del roadmap: la demo completa del curso en producción. La libera el #108.',
    dueOn: '2026-12-20T12:00:00Z',
  },
  {
    title: 'v1.0',
    description: 'Lo que está en "Próximo" del roadmap, más lo que se recorte del MVP.',
    dueOn: null,
  },
];

/** @type {{ name: string, color: string, description: string }[]} */
export const LABELS = [
  { name: 'tipo:feat', color: '1D76DB', description: 'Funcionalidad nueva' },
  { name: 'tipo:fix', color: 'D73A4A', description: 'Corrección de un error' },
  { name: 'tipo:docs', color: '0075CA', description: 'Documentación' },
  {
    name: 'tipo:chore',
    color: 'BFD4F2',
    description: 'Herramientas, configuración, CI o dependencias',
  },
  {
    name: 'tipo:refactor',
    color: 'C5DEF5',
    description: 'Cambio interno sin cambiar el comportamiento',
  },
  { name: 'tipo:test', color: 'BFDADC', description: 'Tests' },
  {
    name: 'spec',
    color: '5319E7',
    description: 'Issue padre: un spec con sus tickets como sub-issues',
  },
  {
    name: 'ticket',
    color: 'D4C5F9',
    description: 'Una porción entregable de un spec: una rama, un plan y un PR',
  },
  { name: 'area:api', color: '0E8A16', description: 'apps/api' },
  { name: 'area:web', color: '2EA44F', description: 'apps/web' },
  { name: 'area:shared', color: '7FD99A', description: 'packages/shared' },
  { name: 'area:db', color: '006B75', description: 'Esquema, migraciones y seed' },
  {
    name: 'area:infra',
    color: '5A6B7A',
    description: 'CI, despliegue, Docker y herramientas del monorepo',
  },
  { name: 'area:docs', color: 'C2E0C6', description: 'docs/, ADR y guías' },
  { name: 'needs-triage', color: 'FBCA04', description: 'Hay que clasificarlo' },
  { name: 'needs-info', color: 'F9D0C4', description: 'Falta información de quien lo abrió' },
  { name: 'ready-for-agent', color: '0E8A16', description: 'Listo para que lo tome un agente' },
  { name: 'ready-for-human', color: 'C2E0C6', description: 'Lo tiene que hacer una persona' },
  { name: 'wontfix', color: 'FFFFFF', description: 'No se va a hacer' },
  {
    name: 'recortable',
    color: 'FF9F1C',
    description: 'Sale primero si no llega el tiempo (roadmap)',
  },
  { name: 'dependencias', color: 'EDEDED', description: 'PRs de Dependabot' },
];

/** Etiquetas por defecto de GitHub que se pasan a una nueva y después se borran. */
export const LABEL_MIGRATIONS = {
  bug: 'tipo:fix',
  documentation: 'tipo:docs',
  enhancement: 'tipo:feat',
};

/** Etiquetas por defecto de GitHub que se borran (solo si no tienen issues). `accessibility` se mantiene. */
export const LABELS_TO_DELETE = [
  'duplicate',
  'good first issue',
  'help wanted',
  'invalid',
  'question',
];

/** Opciones de los campos del proyecto. Los colores son los de la API de Projects. */
export const STATUS_OPTIONS = [
  {
    name: 'Backlog',
    color: 'GRAY',
    description: 'Todavía no se puede tomar o no es de esta semana',
  },
  { name: 'Listo', color: 'BLUE', description: 'Sin bloqueos: se puede tomar' },
  { name: 'En curso', color: 'YELLOW', description: 'Alguien lo está haciendo, con su rama' },
  { name: 'En revisión', color: 'PURPLE', description: 'PR abierto' },
  { name: 'Hecho', color: 'GREEN', description: 'Mergeado o cerrado' },
];
export const PRIORITY_FIELD = { from: 'Priority', name: 'Prioridad' };
export const PRIORITY_OPTIONS = [
  { name: 'P0', color: 'RED', description: 'Camino crítico: bloquea a otros' },
  { name: 'P1', color: 'ORANGE', description: 'Del MVP' },
  { name: 'P2', color: 'GRAY', description: 'Recortable' },
];
export const SIZE_FIELD = { from: 'Size', name: 'Tamaño' };
export const ITERATION_FIELD = {
  name: 'Semana',
  startDate: '2026-11-30',
  duration: 7,
  iterations: [
    { title: 'Semana 1', startDate: '2026-11-30', duration: 7 },
    { title: 'Semana 2', startDate: '2026-12-07', duration: 7 },
    { title: 'Semana 3', startDate: '2026-12-14', duration: 7 },
  ],
};

/**
 * Vistas del proyecto. Los campos van por nombre; el script los traduce a IDs. La API REST
 * solo crea vistas: no las edita ni las borra, y no configura las fechas del roadmap.
 * @type {{ name: string, layout: 'table' | 'board' | 'roadmap', filter?: string, columnBy?: string, fields?: string[] }[]}
 */
export const VIEWS = [
  {
    name: 'Tablero',
    layout: 'board',
    filter: 'label:ticket is:open',
    columnBy: 'Status',
    fields: [
      'Title',
      'Labels',
      'Prioridad',
      'Semana',
      'Tamaño',
      'Parent issue',
      'Linked pull requests',
    ],
  },
  {
    name: 'Specs',
    layout: 'table',
    filter: 'label:spec',
    fields: ['Title', 'Sub-issues progress', 'Status', 'Semana', 'Prioridad', 'Milestone'],
  },
  {
    name: 'Por semana',
    layout: 'board',
    filter: 'label:ticket',
    columnBy: 'Semana',
    fields: ['Title', 'Status', 'Prioridad', 'Labels', 'Parent issue'],
  },
  { name: 'Roadmap por semana', layout: 'roadmap', filter: 'is:open' },
];

/**
 * @typedef {'feat' | 'fix' | 'docs' | 'chore' | 'refactor' | 'test'} Kind
 * @typedef {'api' | 'web' | 'shared' | 'db' | 'infra' | 'docs'} Area
 * @typedef {{ kind: Kind, areas: Area[], week: 1 | 2 | 3, priority: 'P0' | 'P1' | 'P2', tickets: number[] }} SpecRow
 * @typedef {{ kind?: Kind, areas?: Area[], week?: 1 | 2 | 3, priority?: 'P0' | 'P1' | 'P2', cuttable?: boolean }} Override
 */

/**
 * Valores de cada spec. Sus tickets heredan el área y la semana; el tipo de un ticket es `feat`
 * y su prioridad es P0 si es de la semana 1 y P1 si no, salvo que una excepción diga otra cosa.
 * @type {Record<number, SpecRow>}
 */
export const SPECS = {
  14: {
    kind: 'chore',
    areas: ['api', 'infra'],
    week: 1,
    priority: 'P0',
    tickets: [28, 29, 30, 31, 32, 33, 2, 34],
  },
  15: {
    kind: 'feat',
    areas: ['api'],
    week: 1,
    priority: 'P0',
    tickets: [35, 36, 37, 38, 39, 40, 41],
  },
  16: {
    kind: 'feat',
    areas: ['api'],
    week: 2,
    priority: 'P1',
    tickets: [42, 43, 44, 45, 46, 47, 48, 49],
  },
  17: { kind: 'feat', areas: ['api'], week: 2, priority: 'P1', tickets: [50, 51, 52, 53, 54] },
  18: { kind: 'feat', areas: ['api'], week: 2, priority: 'P1', tickets: [55, 56, 57, 58, 59] },
  19: {
    kind: 'feat',
    areas: ['api'],
    week: 2,
    priority: 'P1',
    tickets: [60, 61, 62, 63, 64, 65, 66],
  },
  20: { kind: 'feat', areas: ['api'], week: 2, priority: 'P2', tickets: [67, 68] },
  21: { kind: 'feat', areas: ['web'], week: 1, priority: 'P0', tickets: [69, 70, 71, 72, 73, 74] },
  22: { kind: 'feat', areas: ['web'], week: 2, priority: 'P1', tickets: [75, 76, 77, 78] },
  23: { kind: 'feat', areas: ['web'], week: 2, priority: 'P1', tickets: [79, 80, 81, 82, 83, 84] },
  24: {
    kind: 'feat',
    areas: ['web'],
    week: 2,
    priority: 'P1',
    tickets: [85, 86, 87, 88, 89, 90, 91, 92, 93],
  },
  25: {
    kind: 'feat',
    areas: ['api', 'web'],
    week: 2,
    priority: 'P1',
    tickets: [94, 95, 96, 97, 98],
  },
  26: {
    kind: 'feat',
    areas: ['api', 'web'],
    week: 3,
    priority: 'P1',
    tickets: [99, 100, 101, 102, 103],
  },
  27: {
    kind: 'chore',
    areas: ['infra'],
    week: 3,
    priority: 'P1',
    tickets: [104, 105, 106, 107, 108],
  },
  119: { kind: 'chore', areas: ['infra'], week: 1, priority: 'P1', tickets: [120, 121, 122] },
};

/** Excepciones por ticket (la tabla "Tickets" del plan). @type {Record<number, Override>} */
export const TICKET_OVERRIDES = {
  28: { kind: 'chore', areas: ['infra'] },
  29: { kind: 'chore', areas: ['shared'] },
  30: { areas: ['api'] },
  31: { kind: 'chore', areas: ['infra'] },
  32: { areas: ['api'] },
  33: { kind: 'test', areas: ['api'] },
  2: { kind: 'test', areas: ['db'] },
  34: { areas: ['api'] },
  40: { week: 2, priority: 'P1' },
  41: { week: 3, priority: 'P2', cuttable: true },
  48: { week: 3 },
  62: { priority: 'P2', cuttable: true },
  64: { priority: 'P2', cuttable: true },
  65: { week: 3 },
  66: { week: 3 },
  67: { priority: 'P2', cuttable: true },
  68: { week: 3, priority: 'P2', cuttable: true },
  74: { week: 3 },
  78: { priority: 'P2', cuttable: true },
  84: { week: 3 },
  91: { week: 3 },
  92: { week: 3 },
  93: { week: 3 },
  94: { areas: ['api'] },
  95: { areas: ['web'] },
  96: { areas: ['api'] },
  97: { areas: ['web'] },
  98: { areas: ['web'] },
  99: { areas: ['api'] },
  100: { areas: ['api'] },
  101: { areas: ['api'] },
  102: { areas: ['web'] },
  103: { kind: 'test', areas: ['api'] },
  104: { kind: 'chore', areas: ['db'] },
  105: { kind: 'chore' },
  106: { kind: 'chore' },
  107: { kind: 'test' },
  108: { kind: 'chore' },
  120: { kind: 'chore', areas: ['infra'], priority: 'P1' },
  121: { kind: 'chore', areas: ['infra'], priority: 'P1' },
  122: { kind: 'docs', areas: ['docs'], priority: 'P1' },
};

/**
 * Issues cerrados: entran al proyecto como "Hecho", con tipo y área, sin milestone ni semana.
 * @type {Record<number, { kind: Kind, areas: Area[] }>}
 */
export const CLOSED_ISSUES = {
  1: { kind: 'chore', areas: ['db'] },
  6: { kind: 'docs', areas: ['docs'] },
  8: { kind: 'docs', areas: ['docs'] },
  10: { kind: 'docs', areas: ['docs'] },
  12: { kind: 'feat', areas: ['db'] },
  109: { kind: 'fix', areas: ['db'] },
  111: { kind: 'docs', areas: ['db'] },
  113: { kind: 'chore', areas: ['infra'] },
  117: { kind: 'chore', areas: ['infra'] },
};
