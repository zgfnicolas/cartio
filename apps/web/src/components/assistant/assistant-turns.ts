import {
  ASSISTANT_HISTORY_MAX_TURNS,
  type AssistantAppliedFact,
  type AssistantAppliedPreference,
  type AssistantClarificationAnswer,
  type AssistantHistoryTurn,
  type AssistantRefinement,
  type AssistantRelaxedConstraint,
  type AssistantRecommendationCard as Recommendation,
  type AssistantSearchCriteria,
  type AssistantStreamEvent,
  type AssistantToolName,
} from '@cartio/shared';

import { ApiError } from '@/lib/api/api-error';
import {
  answerLabel,
  REFINEMENT_LABELS,
  type ClarificationData,
} from '@/lib/assistant/assistant-clarification';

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

/**
 * Una vuelta que sale de tocar un chip (#278): la pregunta original viaja igual y el servidor aplica
 * el cambio sobre su plan. En pantalla se muestra el texto del chip.
 */
export type FollowUp =
  | { kind: 'refine'; refine: AssistantRefinement }
  | {
      kind: 'answer';
      answer: AssistantClarificationAnswer;
      /** El texto del chip tocado: un comercio o una zona se llaman como en la base (#333). */
      label?: string | undefined;
    };

type Base = { id: string; question: string; followUp?: FollowUp | undefined };

export type AssistantTurn =
  | (Base & { state: 'pending' } & Trace)
  | (Base & {
      state: 'reply';
      message: string;
      recommendations: Recommendation[];
      /** Los filtros con los que buscó el servidor, para el resumen de arriba de la lista (#277). */
      criteria?: AssistantSearchCriteria | undefined;
      /** Lo que el servidor sacó para encontrar algo: nunca se presenta como si cumpliera (#333, RN-30). */
      relaxed?: AssistantRelaxedConstraint[] | undefined;
      /** Preferencias de la memoria que el servidor aplicó (RN-43): "Tuve en cuenta que …". */
      appliedPreferences?: AssistantAppliedPreference[] | undefined;
      /** Datos libres de la memoria que el asistente usó (RN-43, #328): "Tuve en cuenta lo que me contaste". */
      appliedFacts?: AssistantAppliedFact[] | undefined;
    } & Trace)
  | (Base & {
      state: 'abstention';
      message: string;
      reason?: 'location_required' | 'no_personal_data' | undefined;
    } & Trace)
  | (Base & { state: 'clarification'; clarification: ClarificationData } & Trace)
  | (Base & { state: 'error'; error: AssistantErrorInfo })
  | (Base & { state: 'cancelled' });

const phaseMessages: Record<AssistantPhase, string> = {
  searching: 'Buscando en comercios, platos y reseñas de Cartio…',
  generating: 'Preparando una respuesta con esos resultados…',
  validating: 'Verificando las referencias…',
};

// Qué está haciendo el servidor de verdad mientras busca (#264, #332); sin herramienta, el texto genérico.
const toolMessages: Record<AssistantToolName, string> = {
  search_dishes: 'Buscando platos en los menús…',
  search_merchants: 'Buscando comercios…',
  search_review_insights: 'Leyendo reseñas de clientes…',
  get_merchant_details: 'Revisando la ficha del comercio…',
  get_menu: 'Revisando la carta del comercio…',
  compare_merchants: 'Comparando comercios…',
  find_rewards: 'Buscando recompensas activas…',
  resolve_place: 'Ubicando la zona pedida…',
  list_vocabulary: 'Consultando el catálogo de Cartio…',
  my_favorites: 'Revisando tus comercios favoritos…',
  my_stamps: 'Revisando tus sellos y recompensas…',
};

// Dónde buscó, para el resumen de una consulta terminada ("Buscó en menús y reseñas").
const toolSources: Record<AssistantToolName, string> = {
  search_dishes: 'menús',
  search_merchants: 'comercios',
  search_review_insights: 'reseñas',
  get_merchant_details: 'fichas de comercios',
  get_menu: 'cartas',
  compare_merchants: 'comparaciones',
  find_rewards: 'recompensas',
  resolve_place: 'zonas',
  list_vocabulary: 'el catálogo',
  my_favorites: 'tus favoritos',
  my_stamps: 'tus sellos',
};

export const CONNECTING_MESSAGE = 'Conectando con el asistente…';

export const STARTER_QUESTIONS_VISIBLE = 3;
export const STARTER_ROTATION_MS = 8_000;

export const starterQuestions = [
  // Grupo 1: plato puntual, dieta, presupuesto
  '¿Dónde hay milanesas?',
  '¿Qué platos veganos ofrecen?',
  'Algo para comer por menos de $10.000',
  // Grupo 2: tipo + horario, puntaje mínimo, mejor puntuado
  '¿Qué cafeterías están abiertas ahora?',
  '¿Qué lugares tienen al menos 4 estrellas?',
  '¿Cuál es la mejor parrilla puntuada?',
  // Grupo 3: servicios + pagos, reseñas, día y hora
  'Lugares con delivery que acepten transferencia',
  '¿Qué dicen las reseñas sobre el café?',
  '¿Qué heladerías abren el domingo a la noche?',
  // Grupo 4: rango de precio + servicio, semántica, pregunta abierta
  'Restaurantes baratos con mesas afuera',
  'Un lugar tranquilo con wifi para merendar',
  'Quiero algo dulce para comer',
] as const;

export const STARTER_BATCH_COUNT = Math.ceil(starterQuestions.length / STARTER_QUESTIONS_VISIBLE);

/** Devuelve el grupo de 3 preguntas de ejemplo para el índice dado (cíclico). */
export function starterQuestionBatch(batchIndex: number): readonly string[] {
  const normalized =
    ((Math.trunc(batchIndex) % STARTER_BATCH_COUNT) + STARTER_BATCH_COUNT) % STARTER_BATCH_COUNT;
  const start = normalized * STARTER_QUESTIONS_VISIBLE;
  return starterQuestions.slice(start, start + STARTER_QUESTIONS_VISIBLE);
}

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
    case 'assistant_request_limit':
      return {
        code,
        message:
          'Llegaste al máximo de pedidos de hoy al asistente. Mañana vas a poder volver a preguntar. Mientras tanto, buscá comercios con los filtros.',
        canRetry: false,
        dailyLimit: true,
      };
    case 'assistant_token_limit':
      return {
        code,
        message:
          'Llegaste al máximo de uso del asistente de hoy. Mañana vas a poder volver a preguntar. Mientras tanto, buscá comercios con los filtros.',
        canRetry: false,
        dailyLimit: true,
      };
    case 'assistant_server_busy':
      return {
        code,
        message:
          'El asistente llegó a su límite de hoy. Volvé a probar mañana. Tu pregunta no se descontó de las 20 del día.',
        canRetry: false,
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

/** Lo que se ve en la burbuja del cliente: el texto del chip o la pregunta que escribió. */
export function turnLabel(turn: Pick<AssistantTurn, 'question' | 'followUp'>): string {
  if (turn.followUp?.kind === 'refine') return REFINEMENT_LABELS[turn.followUp.refine];
  if (turn.followUp?.kind === 'answer') {
    return turn.followUp.label ?? answerLabel(turn.followUp.answer);
  }
  return turn.question;
}

/**
 * Las últimas vueltas terminadas de la conversación (#278), de las más viejas a las más nuevas. Solo
 * lleva ids y criterios que salieron del servidor: el servidor vuelve a validar cada id (RN-30) y lo
 * trata como dato.
 */
export function buildHistory(turns: readonly AssistantTurn[]): AssistantHistoryTurn[] {
  const history: AssistantHistoryTurn[] = [];
  for (const turn of turns) {
    if (turn.state === 'reply') {
      const menuItemIds = turn.recommendations.flatMap((card) =>
        card.menuItem ? [card.menuItem.menuItemId] : [],
      );
      history.push({
        question: turn.question,
        outcome: 'reply',
        merchantIds: turn.recommendations.map((card) => card.merchantId).slice(0, 3),
        ...(menuItemIds.length > 0 && { menuItemIds: menuItemIds.slice(0, 3) }),
        ...(turn.criteria && { criteria: turn.criteria }),
      });
    } else if (turn.state === 'abstention') {
      history.push({ question: turn.question, outcome: 'abstention' });
    } else if (turn.state === 'clarification') {
      history.push({
        question: turn.question,
        outcome: 'clarification',
        dimension: turn.clarification.dimension,
      });
    }
  }
  return history.slice(-ASSISTANT_HISTORY_MAX_TURNS);
}

/** Los chips que se ofrecen debajo de una respuesta: se oculta el que ya se aplicó. */
export function availableRefinements(
  turn: Extract<AssistantTurn, { state: 'reply' }>,
  hasLocation = false,
): AssistantRefinement[] {
  const applied = turn.followUp?.kind === 'refine' ? turn.followUp.refine : undefined;
  const refinements: AssistantRefinement[] = [];
  if (applied !== 'cheaper' && turn.criteria?.sort !== 'price_asc') refinements.push('cheaper');
  if (applied !== 'open_now' && turn.criteria?.openNow !== true) refinements.push('open_now');
  if (hasLocation && applied !== 'near' && turn.criteria?.near !== true) refinements.push('near');
  return refinements;
}
