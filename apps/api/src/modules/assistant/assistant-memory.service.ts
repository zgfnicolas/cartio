import {
  describeAssistantMemory,
  type AssistantFactMemory,
  type AssistantMemory,
  type AssistantMemoryCandidate,
  type AssistantMemoryListResponse,
} from '@cartio/shared';
import type { Logger } from 'pino';
import { businessDateAt } from '../../lib/business-date.ts';
import {
  classifyMemoryCandidates,
  planMemoryWrite,
  type CandidateDropReason,
  type StoredMemory,
} from './assistant-memory.rules.ts';
import type { StoredFact } from './assistant-memory-facts.rules.ts';
import type { AssistantMemoryRepository } from './assistant-memory.repository.ts';

type AssistantMemoryDeps = {
  repository: AssistantMemoryRepository;
  logger: Pick<Logger, 'info' | 'warn'>;
  /** Zona del negocio (RN-40): el día que cuenta para activar lo deducido. */
  timeZone?: string;
  now?: () => Date;
};

export type RecordMemoryInput = {
  customerId: string;
  /** La pregunta ya anonimizada (RN-42): de ahí tiene que salir la frase de respaldo. */
  question: string;
  candidates: readonly AssistantMemoryCandidate[];
  /** Ids de las preferencias que se aplicaron a esta consulta. */
  usedIds?: readonly string[];
  exceptions?: readonly string[];
};

function toApiMemory(row: StoredMemory): AssistantMemory | undefined {
  const label = describeAssistantMemory(row.key, row.value);
  // Un valor que ya no se puede describir (cambió el vocabulario) no se muestra ni se aplica.
  if (!label) return undefined;
  return {
    id: row.id,
    kind: 'preference',
    key: row.key,
    value: row.value,
    source: row.source,
    status: row.status,
    label,
    lastUsedAt: row.lastUsedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

function toApiFact(row: StoredFact): AssistantFactMemory {
  return {
    id: row.id,
    text: row.text,
    source: row.source,
    status: row.status,
    lastUsedAt: row.lastUsedAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  };
}

export function createAssistantMemoryService({
  repository,
  logger,
  timeZone = 'America/Argentina/Buenos_Aires',
  now = () => new Date(),
}: AssistantMemoryDeps) {
  return {
    async isEnabled(customerId: string): Promise<boolean> {
      return repository.isEnabled(customerId);
    },

    /** Lo que ve el cliente en su perfil: sin lo vencido. */
    async list(customerId: string): Promise<AssistantMemoryListResponse> {
      const [enabled, rows, factRows] = await Promise.all([
        repository.isEnabled(customerId),
        repository.list(customerId),
        repository.listFacts(customerId),
      ]);
      const current = now().getTime();
      const memories = rows
        .filter((row) => row.expiresAt.getTime() > current)
        .flatMap((row) => toApiMemory(row) ?? []);
      // Datos libres (#328): su propio texto, ya anonimizado; los vencidos no se muestran.
      const facts = factRows.filter((row) => row.expiresAt.getTime() > current).map(toApiFact);
      return { enabled, memories, facts };
    },

    /** Activar o apagar. Apagar borra todo lo guardado en la misma transacción (RN-43). */
    async setEnabled(customerId: string, enabled: boolean): Promise<void> {
      await repository.transaction(async (tx) => {
        await tx.saveSettings(customerId, enabled, now());
        if (!enabled) await tx.deleteAll(customerId);
      });
    },

    /** `false` si la preferencia no existe o no es de este cliente (se responde 404). */
    deleteOne(customerId: string, memoryId: string): Promise<boolean> {
      return repository.deleteOne(customerId, memoryId);
    },

    deleteAll(customerId: string): Promise<void> {
      return repository.deleteAll(customerId);
    },

    /** Estado y preferencias activas y vigentes para una consulta, en una sola lectura (RN-43). */
    async load(customerId: string): Promise<{ enabled: boolean; preferences: StoredMemory[] }> {
      const enabled = await repository.isEnabled(customerId);
      if (!enabled) return { enabled, preferences: [] };
      const current = now().getTime();
      const preferences = (await repository.list(customerId)).filter(
        (row) =>
          row.status === 'active' &&
          row.expiresAt.getTime() > current &&
          describeAssistantMemory(row.key, row.value) !== null,
      );
      return { enabled, preferences };
    },

    /**
     * Guarda lo que salió de la consulta (RN-43), después de responder. Clasifica, concilia, vence y
     * aplica el tope en una sola transacción. Si falla, lanza: el llamador lo registra y la respuesta
     * ya salió igual. Devuelve cuántas operaciones hizo (0 con la memoria apagada).
     */
    async record(input: RecordMemoryInput): Promise<{ operations: number }> {
      const at = now();
      const today = businessDateAt(at, timeZone);
      return repository.transaction(async (tx) => {
        const enabled = await tx.isEnabledForUpdate(input.customerId);
        const { accepted, dropped } = classifyMemoryCandidates({
          question: input.question,
          candidates: input.candidates,
          enabled,
          ...(input.exceptions && { exceptions: input.exceptions }),
        });
        if (!enabled) return { operations: 0 };
        const dropCount = Object.values(dropped).reduce((sum, count) => sum + (count ?? 0), 0);
        if (dropCount > 0) {
          // RN-42: solo motivos y cantidades, nunca el texto de la pregunta ni de la frase.
          logger.info(
            {
              event: 'assistant.memory_candidates_dropped',
              dropped: dropped as Record<CandidateDropReason, number>,
            },
            'Se descartaron candidatos de memoria',
          );
        }
        const rows = await tx.list(input.customerId);
        const operations = planMemoryWrite({
          rows,
          candidates: accepted,
          ...(input.usedIds && { usedIds: input.usedIds }),
          today,
          now: at,
        });
        if (operations.length > 0) await tx.apply(input.customerId, operations);
        return { operations: operations.length };
      });
    },
  };
}

export type AssistantMemoryService = ReturnType<typeof createAssistantMemoryService>;
