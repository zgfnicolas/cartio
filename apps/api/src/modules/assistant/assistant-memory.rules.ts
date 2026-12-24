import {
  ASSISTANT_MEMORY_MAX_CANDIDATES,
  ASSISTANT_MEMORY_MAX_PER_CUSTOMER,
  assistantMemoryCandidateSchema,
  describeAssistantMemory,
  isMultiValueMemoryKey,
  menuItemTagSchema,
  redact,
  type AssistantAppliedPreference,
  type AssistantMemoryCandidate,
  type AssistantMemoryKey,
  type AssistantMemorySource,
  type AssistantMemoryStatus,
  type AssistantQuerySpec,
} from '@cartio/shared';

type MerchantType = NonNullable<AssistantQuerySpec['hard']['types']>[number];

// RN-43: plazos y tope iniciales; se ajustan con datos reales y quedan escritos en la regla.
const DAY_MS = 24 * 60 * 60_000;
export const MEMORY_TTL_MS = {
  explicit: 90 * DAY_MS,
  inferred: 30 * DAY_MS,
  pending: 14 * DAY_MS,
} as const;
export const MEMORY_MAX_PER_CUSTOMER = ASSISTANT_MEMORY_MAX_PER_CUSTOMER;

const CONFIDENCE_EXPLICIT = 1;
const CONFIDENCE_PENDING = 0.5;
const CONFIDENCE_PROMOTED = 0.75;
const CONFIDENCE_STEP = 0.1;
const CONFIDENCE_INFERRED_MAX = 0.95;

/** Fila guardada, tal como la lee el repositorio. */
export type StoredMemory = {
  id: string;
  key: AssistantMemoryKey;
  value: string;
  source: AssistantMemorySource;
  status: AssistantMemoryStatus;
  confidence: number;
  seenCount: number;
  /** Día de negocio (RN-40) en que se vio por última vez, `YYYY-MM-DD`. */
  lastSeenDay: string;
  lastUsedAt: Date;
  expiresAt: Date;
  createdAt: Date;
};

export type NewMemory = Omit<StoredMemory, 'id'>;
export type MemoryPatch = Partial<
  Pick<
    StoredMemory,
    | 'value'
    | 'source'
    | 'status'
    | 'confidence'
    | 'seenCount'
    | 'lastSeenDay'
    | 'lastUsedAt'
    | 'expiresAt'
  >
>;

export type MemoryOperation =
  | { type: 'insert'; memory: NewMemory }
  | { type: 'update'; id: string; patch: MemoryPatch }
  | { type: 'delete'; id: string };

// --- Clasificación (candidatos del modelo → candidatos que el servidor acepta) -------------------

export type ClassifiedCandidate = AssistantMemoryCandidate & { value: string };

export type CandidateDropReason =
  | 'disabled'
  | 'invalid'
  | 'evidence_not_in_question'
  | 'momentary'
  | 'personal_data'
  | 'inferred_negation'
  | 'too_many';

export type ClassificationResult = {
  accepted: ClassifiedCandidate[];
  /** Cantidad por motivo; nunca el texto (RN-42). */
  dropped: Partial<Record<CandidateDropReason, number>>;
};

/** Normaliza para comparar: NFKC, minúsculas, sin tildes y con espacios simples. */
export function normalizeMemoryText(text: string): string {
  return text
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

// Marcadores de un pedido de este momento: no dicen nada de los gustos de la persona.
export const MOMENTARY_PATTERN =
  /\b(hoy|esta noche|esta tarde|esta manana|ahora mismo|ahorita|manana|pasado manana|este finde|este fin de semana|esta vez|por esta vez|por hoy|por ahora|de momento|en este momento|el sabado|el domingo|el viernes|la semana que viene)\b/u;

/** La cláusula (entre signos de puntuación) de la pregunta donde aparece la frase de respaldo. */
export function clauseContaining(question: string, evidence: string): string {
  const clauses = question.split(/[,.;:!?¿¡]+|\bpero\b/u).map((clause) => clause.trim());
  return clauses.find((clause) => clause.includes(evidence)) ?? evidence;
}

export function hasPersonalData(text: string, exceptions: readonly string[]): boolean {
  return redact(text, { exceptions }).redacted;
}

/**
 * Parsea los candidatos crudos del modelo uno por uno: uno inválido se descarta sin invalidar el
 * resto ni el plan. Tope de `ASSISTANT_MEMORY_MAX_CANDIDATES` (RN-43).
 */
export function parseMemoryCandidates(raw: unknown): {
  candidates: AssistantMemoryCandidate[];
  invalid: number;
  tooMany: number;
} {
  if (!Array.isArray(raw)) return { candidates: [], invalid: 0, tooMany: 0 };
  const candidates: AssistantMemoryCandidate[] = [];
  let invalid = 0;
  for (const item of raw.slice(0, ASSISTANT_MEMORY_MAX_CANDIDATES)) {
    const parsed = assistantMemoryCandidateSchema.safeParse(item);
    if (parsed.success) candidates.push(parsed.data);
    else invalid += 1;
  }
  return {
    candidates,
    invalid,
    tooMany: Math.max(0, raw.length - ASSISTANT_MEMORY_MAX_CANDIDATES),
  };
}

function normalizeValue(candidate: AssistantMemoryCandidate): string {
  // Se guarda con tildes (se muestra en el perfil); solo se unifican mayúsculas y espacios.
  return candidate.key === 'avoid'
    ? candidate.value.normalize('NFKC').toLowerCase().replace(/\s+/gu, ' ').trim()
    : candidate.value;
}

/**
 * RN-43: un candidato pasa solo si la clave y el valor son válidos, la frase está en **la pregunta
 * actual** (nunca en una reseña ni en el historial), no es momentánea, no tiene datos personales y la
 * memoria está activada. Lo explícito queda activo; lo deducido, pendiente (decide `reconcile`).
 */
export function classifyMemoryCandidates(params: {
  question: string;
  candidates: readonly AssistantMemoryCandidate[];
  enabled: boolean;
  exceptions?: readonly string[];
}): ClassificationResult {
  const dropped: ClassificationResult['dropped'] = {};
  const drop = (reason: CandidateDropReason) => {
    dropped[reason] = (dropped[reason] ?? 0) + 1;
  };
  const accepted: ClassifiedCandidate[] = [];
  if (!params.enabled) {
    if (params.candidates.length > 0) dropped.disabled = params.candidates.length;
    return { accepted, dropped };
  }

  const question = normalizeMemoryText(params.question);
  const exceptions = params.exceptions ?? [];
  for (const candidate of params.candidates) {
    const evidence = normalizeMemoryText(candidate.evidence);
    const value = normalizeValue(candidate);
    if (!evidence || !question.includes(evidence)) {
      drop('evidence_not_in_question');
      continue;
    }
    // Un `avoid` tiene que nombrar lo que se evita en la misma frase: no se acepta un valor inventado.
    if (candidate.key === 'avoid' && !evidence.includes(normalizeMemoryText(value))) {
      drop('evidence_not_in_question');
      continue;
    }
    if (MOMENTARY_PATTERN.test(clauseContaining(question, evidence))) {
      drop('momentary');
      continue;
    }
    if (
      hasPersonalData(candidate.evidence, exceptions) ||
      hasPersonalData(candidate.value, exceptions)
    ) {
      drop('personal_data');
      continue;
    }
    // Solo una negación explícita borra: un "no" deducido no alcanza.
    if (candidate.polarity === 'negative' && candidate.source !== 'explicit') {
      drop('inferred_negation');
      continue;
    }
    accepted.push({ ...candidate, value });
  }
  return { accepted, dropped };
}

// --- Conciliación y refresco ---------------------------------------------------------------------

const ttlFor = (source: AssistantMemorySource, status: AssistantMemoryStatus): number =>
  status === 'pending' ? MEMORY_TTL_MS.pending : MEMORY_TTL_MS[source];

const expiryFor = (source: AssistantMemorySource, status: AssistantMemoryStatus, from: Date) =>
  new Date(from.getTime() + ttlFor(source, status));

/** Puntaje de retención: cuanto más bajo, antes se descarta. Lo pendiente siempre queda por debajo. */
export function retentionScore(memory: StoredMemory | NewMemory, now: Date): number {
  const idleDays = Math.max(0, (now.getTime() - memory.lastUsedAt.getTime()) / DAY_MS);
  const recency = 1 - Math.min(1, idleDays / 90);
  return (memory.status === 'active' ? 10 : 0) + memory.confidence * 5 + recency;
}

type WorkingRow = StoredMemory & { isNew: boolean };

type PlanParams = {
  rows: readonly StoredMemory[];
  candidates: readonly ClassifiedCandidate[];
  /** Preferencias que se usaron en esta consulta: se les refresca el uso. */
  usedIds?: readonly string[];
  today: string;
  now: Date;
  max?: number;
};

/**
 * Arma las operaciones de una escritura (RN-43), en este orden: vencidas → uso → conciliación → tope.
 * Función pura: el servicio las aplica en una transacción. Lo vencido se borra primero, así que una
 * preferencia vencida no bloquea una nueva con la misma clave.
 */
export function planMemoryWrite(params: PlanParams): MemoryOperation[] {
  const { today, now, max = MEMORY_MAX_PER_CUSTOMER } = params;
  const deletes = new Set<string>();
  let rows: WorkingRow[] = [];
  for (const row of params.rows) {
    if (row.expiresAt.getTime() <= now.getTime()) deletes.add(row.id);
    else rows.push({ ...row, isNew: false });
  }
  const patches = new Map<string, MemoryPatch>();
  let tempId = 0;

  const patch = (row: WorkingRow, change: MemoryPatch) => {
    Object.assign(row, change);
    if (!row.isNew) patches.set(row.id, { ...patches.get(row.id), ...change });
  };
  const remove = (row: WorkingRow) => {
    rows = rows.filter((candidate) => candidate !== row);
    if (!row.isNew) {
      patches.delete(row.id);
      deletes.add(row.id);
    }
  };
  const create = (candidate: ClassifiedCandidate, status: AssistantMemoryStatus) => {
    rows.push({
      id: `new:${(tempId += 1)}`,
      isNew: true,
      key: candidate.key,
      value: candidate.value,
      source: candidate.source,
      status,
      confidence: status === 'pending' ? CONFIDENCE_PENDING : CONFIDENCE_EXPLICIT,
      seenCount: 1,
      lastSeenDay: today,
      lastUsedAt: now,
      expiresAt: expiryFor(candidate.source, status, now),
      createdAt: now,
    });
  };

  const used = new Set(params.usedIds ?? []);
  for (const row of rows) {
    if (used.has(row.id) && row.status === 'active') {
      patch(row, { lastUsedAt: now, expiresAt: expiryFor(row.source, row.status, now) });
    }
  }

  const sameSlot = (row: WorkingRow, candidate: ClassifiedCandidate, status: string) =>
    row.key === candidate.key &&
    row.status === status &&
    (isMultiValueMemoryKey(candidate.key) || status === 'pending'
      ? row.value === candidate.value
      : true);

  for (const candidate of params.candidates) {
    const multi = isMultiValueMemoryKey(candidate.key);
    const active = rows.find((row) => sameSlot(row, candidate, 'active'));
    const pending = rows.find(
      (row) =>
        row.key === candidate.key && row.status === 'pending' && row.value === candidate.value,
    );

    // Negación explícita: borra lo que dice la persona que ya no es.
    if (candidate.polarity === 'negative') {
      if (active && active.value === candidate.value) remove(active);
      if (pending) remove(pending);
      continue;
    }

    if (candidate.source === 'explicit') {
      if (pending) remove(pending);
      if (active && active.value === candidate.value) {
        refresh(active, candidate);
      } else if (active && !multi) {
        // Otro valor explícito: se modifica la fila (una sola por clave).
        patch(active, {
          value: candidate.value,
          source: 'explicit',
          status: 'active',
          confidence: CONFIDENCE_EXPLICIT,
          seenCount: 1,
          lastSeenDay: today,
          lastUsedAt: now,
          expiresAt: expiryFor('explicit', 'active', now),
        });
      } else {
        create(candidate, 'active');
      }
      continue;
    }

    // Deducido sobre lo explícito de la misma clave: no hace nada.
    if (!multi && active && active.source === 'explicit' && active.value !== candidate.value) {
      continue;
    }
    if (active && active.value === candidate.value) {
      refresh(active, candidate);
      continue;
    }
    if (!pending) {
      create(candidate, 'pending');
      continue;
    }
    // Se repitió: con otro día de negocio pasa a activa; el mismo día no suma.
    if (pending.lastSeenDay === today) continue;
    const previous = !multi && active ? active : undefined;
    if (previous) remove(previous);
    patch(pending, {
      status: 'active',
      seenCount: pending.seenCount + 1,
      confidence: CONFIDENCE_PROMOTED,
      lastSeenDay: today,
      lastUsedAt: now,
      expiresAt: expiryFor('inferred', 'active', now),
    });
  }

  function refresh(row: WorkingRow, candidate: ClassifiedCandidate) {
    const newDay = row.lastSeenDay !== today;
    patch(row, {
      seenCount: newDay ? row.seenCount + 1 : row.seenCount,
      confidence:
        candidate.source === 'explicit'
          ? CONFIDENCE_EXPLICIT
          : Math.min(CONFIDENCE_INFERRED_MAX, row.confidence + (newDay ? CONFIDENCE_STEP : 0)),
      lastSeenDay: today,
      lastUsedAt: now,
      expiresAt: expiryFor(row.source, row.status, now),
    });
    // Un explícito sobre una fila deducida del mismo valor la vuelve explícita.
    if (candidate.source === 'explicit' && row.source !== 'explicit') {
      patch(row, { source: 'explicit', expiresAt: expiryFor('explicit', row.status, now) });
    }
  }

  // Tope por cliente: primero lo pendiente y lo de menor retención (D11, sin cron).
  if (rows.length > max) {
    const victims = [...rows]
      .sort((a, b) => retentionScore(a, now) - retentionScore(b, now) || a.id.localeCompare(b.id))
      .slice(0, rows.length - max);
    for (const victim of victims) remove(victim);
  }

  const operations: MemoryOperation[] = [];
  for (const id of deletes) operations.push({ type: 'delete', id });
  for (const [id, change] of patches) operations.push({ type: 'update', id, patch: change });
  for (const row of rows) {
    if (row.isNew) {
      operations.push({
        type: 'insert',
        memory: {
          key: row.key,
          value: row.value,
          source: row.source,
          status: row.status,
          confidence: row.confidence,
          seenCount: row.seenCount,
          lastSeenDay: row.lastSeenDay,
          lastUsedAt: row.lastUsedAt,
          expiresAt: row.expiresAt,
          createdAt: row.createdAt,
        },
      });
    }
  }
  return operations;
}

// --- Uso: de preferencias activas a la especificación de búsqueda --------------------------------

export type AppliedMemory = AssistantAppliedPreference & { id: string };

export type PreferenceApplication = {
  spec: AssistantQuerySpec;
  /** Tipos que le gustan al cliente: el servidor los usa como peso del ranking, no como filtro. */
  preferredTypes: MerchantType[];
  applied: AppliedMemory[];
};

const SEARCH_TARGETS = new Set<AssistantQuerySpec['target']>(['dish', 'merchant']);

const isDietTag = (value: string) => menuItemTagSchema.safeParse(value).success;

/**
 * RN-43, RN-30: completa la especificación con las preferencias activas **solo donde la pregunta no
 * dijo nada**; lo que pide la pregunta siempre gana. Es una mezcla del servidor: el modelo no ve las
 * preferencias como instrucción y los filtros resultantes pasan por las mismas validaciones.
 */
export function applyPreferencesToSpec(params: {
  spec: AssistantQuerySpec;
  memories: readonly (Pick<StoredMemory, 'id' | 'key' | 'value' | 'status'> &
    Partial<Pick<StoredMemory, 'source'>>)[];
  hasLocation: boolean;
  /** Zonas que existen hoy en el catálogo; si se informa, una zona guardada que ya no está no se aplica. */
  knownPlaceSlugs?: ReadonlySet<string> | undefined;
}): PreferenceApplication {
  const { spec, hasLocation } = params;
  const hard = { ...spec.hard };
  const exclude = { ...spec.exclude };
  const preferredTypes: MerchantType[] = [];
  const applied: AppliedMemory[] = [];
  if (!SEARCH_TARGETS.has(spec.target)) return { spec, preferredTypes, applied };

  const isDish = spec.target === 'dish';
  const asked = new Set(spec.keywords.map(normalizeMemoryText));
  const label = (memory: { key: AssistantMemoryKey; value: string }) =>
    describeAssistantMemory(memory.key, memory.value);
  const mark = (memory: { id: string; key: AssistantMemoryKey; value: string }) => {
    const text = label(memory);
    if (text) applied.push({ id: memory.id, key: memory.key, value: memory.value, label: text });
  };

  for (const memory of params.memories) {
    if (memory.status !== 'active') continue;
    switch (memory.key) {
      case 'diet': {
        const tag = menuItemTagSchema.safeParse(memory.value);
        if (!tag.success) break;
        const alreadyAsked = (hard.dietaryTags?.length ?? 0) > 0;
        const excluded = exclude.dietaryTags?.includes(tag.data) ?? false;
        if (alreadyAsked || excluded) break;
        hard.dietaryTags = [tag.data];
        mark(memory);
        break;
      }
      case 'avoid': {
        if (!isDish || asked.has(normalizeMemoryText(memory.value))) break;
        if (isDietTag(memory.value)) {
          const tags = exclude.dietaryTags ?? [];
          const tag = menuItemTagSchema.parse(memory.value);
          if (tags.includes(tag) || hard.dietaryTags?.includes(tag) || tags.length >= 5) break;
          exclude.dietaryTags = [...tags, tag];
        } else {
          const terms = exclude.terms ?? [];
          if (terms.includes(memory.value) || terms.length >= 12) break;
          exclude.terms = [...terms, memory.value];
        }
        mark(memory);
        break;
      }
      case 'budget': {
        const [kind, amount = ''] = memory.value.split(':');
        const stated =
          hard.priceRanges !== undefined ||
          hard.maxPriceCents !== undefined ||
          hard.minPriceCents !== undefined ||
          hard.maxSpendPerPersonCents !== undefined;
        if (stated) break;
        if (kind === 'range') {
          const max = Number(amount);
          hard.priceRanges = Array.from({ length: max }, (_, index) => index + 1);
        } else if (isDish) {
          hard.maxPriceCents = Number(amount);
        } else {
          hard.maxSpendPerPersonCents = Number(amount);
        }
        mark(memory);
        break;
      }
      case 'area': {
        // La pregunta gana: zona dicha, "cerca mío" o ubicación del dispositivo.
        const placed =
          hard.placeSlug !== undefined ||
          hard.placeId !== undefined ||
          hard.near === true ||
          hasLocation;
        if (placed) break;
        if (params.knownPlaceSlugs && !params.knownPlaceSlugs.has(memory.value)) break;
        hard.placeSlug = memory.value;
        mark(memory);
        break;
      }
      case 'likes_type': {
        const type = memory.value as MerchantType;
        // Solo se devuelve como peso: hasta que el ranking lo use no se le dice al cliente que se aplicó.
        if (isDish || preferredTypes.includes(type)) break;
        preferredTypes.push(type);
        break;
      }
      case 'dislikes_type': {
        const type = memory.value as MerchantType;
        const askedFor = hard.types?.includes(type) ?? false;
        const types = exclude.types ?? [];
        if (askedFor || types.includes(type) || types.length >= 5) break;
        exclude.types = [...types, type];
        mark(memory);
        break;
      }
      case 'occasion_default': {
        if (isDish || hard.occasion !== undefined) break;
        hard.occasion = memory.value as NonNullable<AssistantQuerySpec['hard']['occasion']>;
        mark(memory);
        break;
      }
    }
  }

  return { spec: applied.length > 0 ? { ...spec, hard, exclude } : spec, preferredTypes, applied };
}
