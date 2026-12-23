import type { Logger } from 'pino';
import { businessDateAt } from '../../lib/business-date.ts';
import {
  FACT_RECALL_LIMIT,
  classifyFactCandidates,
  planFactWrite,
  reconcileFact,
  selectRecalledFacts,
  type FactCandidate,
  type FactDropReason,
  type FactNeighbor,
  type FactWriteItem,
  type MarkIgnoredReason,
} from './assistant-memory-facts.rules.ts';
import type { AssistantMemoryRepository } from './assistant-memory.repository.ts';

type AssistantMemoryFactsDeps = {
  repository: AssistantMemoryRepository;
  /** Embedding local de `multilingual-e5-small` (prefijo `query:`), siempre sobre texto anonimizado. */
  embedQuery: (text: string) => Promise<number[]>;
  logger: Pick<Logger, 'info' | 'warn'>;
  /** Zona del negocio (RN-40): el día que cuenta para activar lo deducido. */
  timeZone?: string;
  now?: () => Date;
};

export type RecordFactsInput = {
  customerId: string;
  /** La pregunta ya anonimizada (RN-42): de ahí tiene que salir la frase de respaldo. */
  question: string;
  candidates: readonly FactCandidate[];
  /** Ids de los datos libres que recibió el plan en esta solicitud: solo esos pueden marcarse. */
  offeredIds?: ReadonlySet<string>;
  /** Ids de los datos recuperados y usados en esta consulta: se les refresca el uso. */
  usedIds?: readonly string[];
  exceptions?: readonly string[];
};

/** Cuántos vecinos se miran por candidato para conciliar (la marca del plan puede apuntar a cualquiera). */
const RECONCILE_NEIGHBORS = 3;

/**
 * Datos libres del cliente (RN-43, #328): recuperación para una pregunta y escritura con conciliación
 * por similitud. Los embeddings se calculan siempre fuera de la transacción.
 */
export function createAssistantMemoryFactsService({
  repository,
  embedQuery,
  logger,
  timeZone = 'America/Argentina/Buenos_Aires',
  now = () => new Date(),
}: AssistantMemoryFactsDeps) {
  return {
    /**
     * Los datos libres activos más parecidos a la pregunta (3 a 5). Con la memoria apagada devuelve `[]`
     * sin calcular nada. Si falla, lanza: el llamador sigue sin memoria.
     */
    async recall(input: { customerId: string; question: string }): Promise<FactNeighbor[]> {
      if (!(await repository.isEnabled(input.customerId))) return [];
      const at = now();
      const embedding = await embedQuery(input.question);
      const neighbors = await repository.findNearestFacts({
        customerId: input.customerId,
        embedding,
        // Se piden de más: lo pendiente y lo que no llega al piso se filtra después.
        limit: FACT_RECALL_LIMIT * 2,
        now: at,
      });
      return selectRecalledFacts(neighbors, at);
    },

    /**
     * Guarda lo que salió de la consulta, después de responder. Clasifica, calcula los embeddings,
     * concilia contra los vecinos, vence y aplica el tope en una sola transacción. Si falla, lanza:
     * el llamador lo registra y la respuesta ya salió igual. Devuelve cuántas operaciones hizo.
     */
    async record(input: RecordFactsInput): Promise<{ operations: number }> {
      if (!(await repository.isEnabled(input.customerId))) return { operations: 0 };
      const at = now();
      const today = businessDateAt(at, timeZone);

      const { accepted, dropped } = classifyFactCandidates({
        question: input.question,
        candidates: input.candidates,
        enabled: true,
        ...(input.exceptions && { exceptions: input.exceptions }),
      });
      const dropCount = Object.values(dropped).reduce((sum, count) => sum + (count ?? 0), 0);
      if (dropCount > 0) {
        // RN-42: solo motivos y cantidades, nunca el texto de la pregunta ni de la frase.
        logger.info(
          {
            event: 'assistant.memory_candidates_dropped',
            kind: 'fact',
            dropped: dropped as Record<FactDropReason, number>,
          },
          'Se descartaron candidatos de memoria',
        );
      }
      const usedIds = input.usedIds ?? [];
      if (accepted.length === 0 && usedIds.length === 0) return { operations: 0 };

      // Fuera de la transacción: calcular un embedding tarda y no debe retener la fila bloqueada.
      const embeddings = new Map<number, number[]>();
      for (const [index, candidate] of accepted.entries()) {
        embeddings.set(index, await embedQuery(candidate.text));
      }

      return repository.transaction(async (tx) => {
        // Bloquea la fila del consentimiento: serializa las escrituras del cliente y el apagado.
        if (!(await tx.isEnabledForUpdate(input.customerId))) return { operations: 0 };

        const offeredIds = input.offeredIds ?? new Set<string>();
        const ignoredMarks: Partial<Record<MarkIgnoredReason, number>> = {};
        const items: FactWriteItem[] = [];
        for (const [index, candidate] of accepted.entries()) {
          const neighbors = await tx.findNearestFacts({
            customerId: input.customerId,
            embedding: embeddings.get(index) ?? [],
            limit: RECONCILE_NEIGHBORS,
            now: at,
          });
          const { decision, ignoredMark } = reconcileFact({ candidate, neighbors, offeredIds });
          if (ignoredMark) ignoredMarks[ignoredMark] = (ignoredMarks[ignoredMark] ?? 0) + 1;
          items.push({ candidate, decision });
        }
        if (Object.keys(ignoredMarks).length > 0) {
          logger.info(
            { event: 'assistant.memory_mark_ignored', ignoredMarks },
            'Se ignoraron marcas del plan que no se pudieron verificar',
          );
        }

        const rows = await tx.listFacts(input.customerId);
        const operations = planFactWrite({ rows, items, usedIds, today, now: at });
        if (operations.length > 0) await tx.applyFacts(input.customerId, operations, embeddings);
        return { operations: operations.length };
      });
    },
  };
}

export type AssistantMemoryFactsService = ReturnType<typeof createAssistantMemoryFactsService>;
