import type {
  AssistantRecommendationCard as Recommendation,
  AssistantSearchCriteria,
  AssistantStreamEvent,
  AssistantToolName,
} from '@cartio/shared';

import { ApiError } from '@/lib/api/api-error';

export type StatusEvent = Extract<AssistantStreamEvent, { event: 'status' }>;
export type AssistantPhase = StatusEvent['data']['phase'];

export type AssistantErrorInfo = {
  code: string;
  message: string;
  canRetry: boolean;
  dailyLimit?: boolean;
};

/** Un paso real que informó el servidor por el SSE (#264): una fase o una herramienta. */
export type AssistantStep = { key: string; label: string };

/** Lo que el servidor contó que hizo: los pasos en orden y las herramientas que usó. */
type Trace = { steps: AssistantStep[]; tools: AssistantToolName[] };

export type AssistantTurn =
  | ({ id: string; question: string; state: 'pending' } & Trace)
  | ({
      id: string;
      question: string;
      state: 'reply';
      message: string;
      recommendations: Recommendation[];
      /** Los filtros con los que buscó el servidor, para el resumen de arriba de la lista (#277). */
      criteria?: AssistantSearchCriteria | undefined;
    } & Trace)
  | ({ id: string; question: string; state: 'abstention'; message: string } & Trace)
  | { id: string; question: string; state: 'error'; error: AssistantErrorInfo }
  | { id: string; question: string; state: 'cancelled' };

const phaseMessages: Record<AssistantPhase, string> = {
  searching: 'Buscando en comercios, platos y reseñas de Cartio…',
  generating: 'Preparando una respuesta con esos resultados…',
  validating: 'Verificando las referencias…',
};

// Qué está haciendo el servidor de verdad mientras busca (#264); sin herramienta, el texto genérico.
const toolMessages: Record<AssistantToolName, string> = {
  search_menu_items: 'Buscando platos en los menús…',
  search_merchants: 'Buscando comercios…',
  search_reviews: 'Leyendo reseñas de clientes…',
  get_merchant: 'Revisando la ficha del comercio…',
};

// Dónde buscó, para el resumen de una consulta terminada ("Buscó en menús y reseñas").
const toolSources: Record<AssistantToolName, string> = {
  search_menu_items: 'menús',
  search_merchants: 'comercios',
  search_reviews: 'reseñas',
  get_merchant: 'fichas de comercios',
};

export const CONNECTING_MESSAGE = 'Conectando con el asistente…';

export const starterQuestions = ['¿Dónde hay milanesas?', '¿Qué platos veganos ofrecen?'] as const;

export function phaseMessage(phase: AssistantPhase | undefined, tool?: AssistantToolName): string {
  if (!phase) return CONNECTING_MESSAGE;
  return phase === 'searching' && tool ? toolMessages[tool] : phaseMessages[phase];
}

/**
 * Suma un evento `status` a lo que ya contó el servidor. Un paso igual al último no se repite
 * (dos búsquedas seguidas en los menús son un solo paso a la vista).
 */
export function addStatus(trace: Trace, data: StatusEvent['data']): Trace {
  const key = data.tool ?? data.phase;
  const last = trace.steps.at(-1);
  const steps =
    last?.key === key
      ? trace.steps
      : [...trace.steps, { key, label: phaseMessage(data.phase, data.tool) }];
  const tools =
    data.tool && !trace.tools.includes(data.tool) ? [...trace.tools, data.tool] : trace.tools;
  return { steps, tools };
}

/** "Buscó en menús y reseñas"; sin herramientas informadas, "Buscó en Cartio". */
export function searchSummary(tools: readonly AssistantToolName[]): string {
  const sources = tools.map((tool) => toolSources[tool]);
  if (sources.length === 0) return 'Buscó en Cartio';
  if (sources.length === 1) return `Buscó en ${sources[0]}`;
  return `Buscó en ${sources.slice(0, -1).join(', ')} y ${sources.at(-1)}`;
}

export function assistantErrorInfo(code: string, status = 500): AssistantErrorInfo {
  switch (code) {
    case 'assistant_daily_limit':
      return {
        code,
        message:
          'Llegaste a las 20 consultas de hoy. Mañana vas a poder volver a preguntar. Mientras tanto, buscá comercios con los filtros.',
        canRetry: false,
        dailyLimit: true,
      };
    case 'assistant_minute_limit':
      return {
        code,
        message: 'Hiciste varias consultas seguidas. Probá de nuevo en un momento.',
        canRetry: true,
      };
    case 'assistant_query_in_progress':
      return {
        code,
        message: 'Ya hay una consulta en curso. Esperá a que termine antes de enviar otra.',
        canRetry: true,
      };
    case 'assistant_provider_rate_limited':
      return {
        code,
        message:
          'El asistente está ocupado, probá en un minuto. Tu pregunta no se descontó de las 20 del día.',
        canRetry: true,
      };
    case 'assistant_timeout':
      return { code, message: 'La consulta tardó demasiado. Probá de nuevo.', canRetry: true };
    case 'assistant_tool_unavailable':
      return {
        code,
        message: 'No pudimos consultar Cartio ahora. Probá de nuevo en un momento.',
        canRetry: true,
      };
    case 'assistant_invalid_response':
    case 'invalid_response':
      return {
        code,
        message: 'No pudimos preparar una respuesta segura. Probá de nuevo.',
        canRetry: true,
      };
    case 'assistant_unavailable':
    case 'assistant_shutting_down':
      return {
        code,
        message: 'El asistente no está disponible ahora. Probá de nuevo más tarde.',
        canRetry: true,
      };
    case 'unauthenticated':
      return {
        code,
        message: 'Tu sesión venció. Iniciá sesión y volvé a probar.',
        canRetry: false,
      };
    case 'forbidden':
      return {
        code,
        message: 'No tenés permiso para usar el asistente.',
        canRetry: false,
      };
    case 'network_error':
    case 'server_waking':
    case 'http_error':
      return {
        code,
        message:
          code === 'server_waking' || (code === 'http_error' && status >= 502)
            ? 'El servidor todavía se está despertando. Probá de nuevo en un momento.'
            : 'Sin conexión. Revisá tu conexión y probá de nuevo.',
        canRetry: true,
      };
    default:
      return {
        code,
        message:
          status >= 500
            ? 'No pudimos completar tu consulta. Probá de nuevo en un momento.'
            : 'No pudimos procesar la consulta. Probá de nuevo.',
        canRetry: true,
      };
  }
}

export function errorInfoFrom(error: unknown): AssistantErrorInfo {
  if (error instanceof ApiError) return assistantErrorInfo(error.code, error.status);
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return assistantErrorInfo('assistant_timeout', 504);
  }
  return assistantErrorInfo('assistant_unavailable');
}
