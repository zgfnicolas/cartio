import { redact, type AssistantQueryRequest, type RedactionKind } from '@cartio/shared';

export type CatalogNames = () => Promise<readonly string[]>;

/**
 * Anonimiza lo que escribió la persona antes de que lo vea nadie más (RN-42, #322): la cuota y
 * `assistant_queries`, el plan, el proveedor de IA y los logs trabajan solo con esta versión.
 * La pregunta y las preguntas anteriores de la conversación son texto libre; el resto de la
 * consulta (ubicación, criterios, ids) es estructurado y no se toca.
 */
export function anonymizeAssistantInput(
  input: AssistantQueryRequest,
  exceptions: readonly string[],
): { input: AssistantQueryRequest; findings: Partial<Record<RedactionKind, number>> } {
  const findings: Partial<Record<RedactionKind, number>> = {};
  const clean = (text: string) => {
    const result = redact(text, { exceptions });
    for (const [kind, count] of Object.entries(result.findings)) {
      findings[kind as RedactionKind] = (findings[kind as RedactionKind] ?? 0) + count;
    }
    return result.text;
  };
  const question = clean(input.question);
  const history = input.history?.map((turn) => ({ ...turn, question: clean(turn.question) }));
  return {
    input: { ...input, question, ...(history && { history }) },
    findings,
  };
}

/** Lee los nombres del catálogo como mucho una vez por ventana; si falla, sigue con la lista anterior. */
export function createCachedCatalogNames(
  load: () => Promise<readonly string[]>,
  { ttlMs = 60_000, now = () => Date.now() }: { ttlMs?: number; now?: () => number } = {},
): CatalogNames {
  let cached: { names: readonly string[]; loadedAt: number } | undefined;
  let pending: Promise<readonly string[]> | undefined;
  return async () => {
    if (cached && now() - cached.loadedAt < ttlMs) return cached.names;
    pending ??= load()
      .then((names) => {
        cached = { names, loadedAt: now() };
        return names;
      })
      .catch(() => cached?.names ?? [])
      .finally(() => {
        pending = undefined;
      });
    return pending;
  };
}
