'use client';

import {
  assistantQueryRequestSchema,
  type AssistantRecommendationCard as Recommendation,
  type AssistantStreamEvent,
  type AssistantQueryRequest,
  type AssistantToolName,
} from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { Sparkles } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { ScreenHeading } from '@/components/auth/screen-heading';
import { AssistantRecommendationCard } from '@/components/assistant/assistant-recommendation-card';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError } from '@/lib/api/api-error';
import { readAssistantStream } from '@/lib/assistant/assistant-stream';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useSessionApiClient } from '@/lib/auth/session-provider';
import { routes } from '@/lib/routes';

type StatusEvent = Extract<AssistantStreamEvent, { event: 'status' }>;

type AssistantErrorInfo = {
  code: string;
  message: string;
  canRetry: boolean;
  dailyLimit?: boolean;
};

type AssistantTurn =
  | {
      id: string;
      question: string;
      state: 'pending';
      phase?: StatusEvent['data']['phase'];
      tool?: AssistantToolName | undefined;
    }
  | {
      id: string;
      question: string;
      state: 'reply';
      message: string;
      recommendations: Recommendation[];
    }
  | { id: string; question: string; state: 'abstention'; message: string }
  | { id: string; question: string; state: 'error'; error: AssistantErrorInfo }
  | { id: string; question: string; state: 'cancelled' };

const phaseMessages: Record<StatusEvent['data']['phase'], string> = {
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

const starterQuestions = ['¿Dónde hay milanesas?', '¿Qué platos veganos ofrecen?'] as const;

function assistantErrorInfo(code: string, status = 500): AssistantErrorInfo {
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

function errorInfoFrom(error: unknown): AssistantErrorInfo {
  if (error instanceof ApiError) return assistantErrorInfo(error.code, error.status);
  if (error instanceof DOMException && error.name === 'TimeoutError') {
    return assistantErrorInfo('assistant_timeout', 504);
  }
  return assistantErrorInfo('assistant_unavailable');
}

function phaseMessage(
  phase: StatusEvent['data']['phase'] | undefined,
  tool?: AssistantToolName,
): string {
  if (!phase) return 'Conectando con el asistente…';
  return phase === 'searching' && tool ? toolMessages[tool] : phaseMessages[phase];
}

function TerminalView({
  turn,
  onUseQuestion,
}: {
  turn:
    | { state: 'reply'; message: string; recommendations: Recommendation[] }
    | { state: 'abstention'; message: string };
  onUseQuestion: (question: string) => void;
}) {
  if (turn.state === 'reply') {
    return (
      <div className="flex flex-col gap-4">
        <p className="break-words">{turn.message}</p>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))] gap-3">
          {turn.recommendations.map((card, index) => (
            <AssistantRecommendationCard key={card.merchantId} card={card} index={index} />
          ))}
        </div>
        <p className="text-xs text-ink-muted">Los datos de precios y puntajes salen de Cartio.</p>
      </div>
    );
  }

  if (turn.state === 'abstention') {
    return (
      <div className="flex flex-col gap-3">
        <p className="font-semibold">{turn.message}</p>
        <p>No te voy a recomendar lugares que no están en el sistema.</p>
        <ul className="flex flex-wrap gap-2">
          {starterQuestions.map((question) => (
            <li key={question}>
              <Button variant="secondary" onClick={() => onUseQuestion(question)}>
                {question}
              </Button>
            </li>
          ))}
        </ul>
        <Link
          href={routes.home}
          className="inline-flex min-h-11 items-center font-semibold text-blue underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
        >
          Buscar con filtros
        </Link>
      </div>
    );
  }

  return null;
}

function TurnView({
  turn,
  onRetry,
  onCancel,
  onUseQuestion,
}: {
  turn: AssistantTurn;
  onRetry: (turn: AssistantTurn) => void;
  onCancel: () => void;
  onUseQuestion: (question: string) => void;
}) {
  return (
    <li className="flex scroll-mt-4 flex-col gap-3" data-turn-id={turn.id}>
      <div className="ml-auto max-w-[90%] rounded-md border-2 border-ink bg-ink px-4 py-3 text-white">
        <p className="sr-only">Tu pregunta</p>
        <p className="break-words">{turn.question}</p>
      </div>

      <div
        aria-busy={turn.state === 'pending'}
        className="mr-auto flex w-full max-w-full flex-col gap-3 rounded-md border-2 border-ink bg-paper p-4 text-ink shadow-md md:max-w-[96%]"
      >
        {turn.state === 'pending' && (
          <>
            <p>{phaseMessage(turn.phase, turn.tool)}</p>
            <Button variant="secondary" onClick={onCancel}>
              Cancelar consulta
            </Button>
          </>
        )}

        {turn.state === 'reply' && <TerminalView turn={turn} onUseQuestion={onUseQuestion} />}

        {turn.state === 'abstention' && <TerminalView turn={turn} onUseQuestion={onUseQuestion} />}

        {turn.state === 'error' && (
          <Banner
            tone={turn.error.dailyLimit ? 'neutral' : 'error'}
            announce={!turn.error.dailyLimit}
            title={turn.error.message}
          >
            <div className="flex flex-wrap items-center gap-2">
              {turn.error.canRetry && (
                <Button variant="secondary" onClick={() => onRetry(turn)}>
                  Reintentar
                </Button>
              )}
              <Button asChild variant="secondary">
                <Link href={routes.home}>Ver comercios</Link>
              </Button>
            </div>
          </Banner>
        )}

        {turn.state === 'cancelled' && (
          <p>Cancelaste la consulta. Podés volver a enviarla si querés.</p>
        )}
      </div>
    </li>
  );
}

export function AssistantScreen() {
  const user = useCurrentUser();
  return <AssistantConversation key={user.data?.id ?? 'session'} user={user} />;
}

function AssistantConversation({ user }: { user: ReturnType<typeof useCurrentUser> }) {
  const client = useSessionApiClient();
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [dailyLimitReached, setDailyLimitReached] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const mountedRef = useRef(false);
  const scrollToTurnRef = useRef<string | null>(null);
  const activeRequestRef = useRef<{ turnId: string; controller: AbortController } | null>(null);
  const {
    formState: { errors },
    getValues,
    handleSubmit,
    register,
    reset,
    setFocus,
    setValue,
    control,
  } = useForm<AssistantQueryRequest>({
    defaultValues: { question: '' },
    mode: 'onSubmit',
    resolver: zodResolver(assistantQueryRequestSchema),
  });

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeRequestRef.current?.controller.abort();
    };
  }, []);

  const updateTurn = (id: string, update: (turn: AssistantTurn) => AssistantTurn) => {
    setTurns((current) => current.map((turn) => (turn.id === id ? update(turn) : turn)));
  };

  // Al enviar (o reintentar), la pregunta sube al inicio para que se vea el comienzo de la
  // respuesta. Las fases y la respuesta no vuelven a mover la pantalla.
  useEffect(() => {
    const turnId = scrollToTurnRef.current;
    if (!turnId) return;
    scrollToTurnRef.current = null;
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .querySelector(`[data-turn-id="${turnId}"]`)
      ?.scrollIntoView?.({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [turns]);

  async function sendQuestion(question: string, retryTurnId?: string): Promise<void> {
    const turnId = retryTurnId ?? crypto.randomUUID();
    const profileId = user.data?.id;
    if (!profileId) return;

    setTurns((current) => {
      if (retryTurnId) {
        return current.map((turn) =>
          turn.id === turnId ? { id: turnId, question, state: 'pending' } : turn,
        );
      }
      return [...current, { id: turnId, question, state: 'pending' }];
    });
    scrollToTurnRef.current = turnId;
    setActiveTurnId(turnId);
    setAnnouncement('Enviando la pregunta al asistente.');

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(75_000)]);
    activeRequestRef.current = { turnId, controller };

    try {
      const response = await client.postStream('/assistant/queries', {
        request: assistantQueryRequestSchema,
        body: { question },
        signal,
      });
      const terminal = await readAssistantStream(
        response,
        (event) => {
          if (!mountedRef.current) return;
          // Sin `tool` (otra fase, o una API que todavía no lo manda) se limpia el anterior.
          updateTurn(turnId, (turn) =>
            turn.state === 'pending'
              ? { ...turn, phase: event.data.phase, tool: event.data.tool }
              : turn,
          );
          setAnnouncement(phaseMessage(event.data.phase, event.data.tool));
        },
        signal,
      );

      if (!mountedRef.current) return;
      if (terminal.event === 'error') {
        const error = assistantErrorInfo(terminal.data.code, terminal.data.status);
        updateTurn(turnId, () => ({ id: turnId, question, state: 'error', error }));
        setAnnouncement(error.dailyLimit ? error.message : '');
      } else if (terminal.event === 'reply') {
        updateTurn(turnId, () => ({
          id: turnId,
          question,
          state: 'reply',
          message: terminal.data.message,
          recommendations: terminal.data.recommendations,
        }));
        setAnnouncement('Llegó una respuesta con referencias de Cartio.');
        if (getValues('question').trim() === question) reset({ question: '' });
      } else {
        updateTurn(turnId, () => ({
          id: turnId,
          question,
          state: 'abstention',
          message: terminal.data.message,
        }));
        setAnnouncement(terminal.data.message);
      }
    } catch (error) {
      if (!mountedRef.current || controller.signal.aborted) return;
      const info = errorInfoFrom(error);
      updateTurn(turnId, () => ({ id: turnId, question, state: 'error', error: info }));
      setAnnouncement(info.dailyLimit ? info.message : '');
      if (info.dailyLimit) setDailyLimitReached(true);
    } finally {
      if (activeRequestRef.current?.turnId === turnId) activeRequestRef.current = null;
      if (mountedRef.current) {
        setActiveTurnId((active) => (active === turnId ? null : active));
      }
    }
  }

  function cancelActiveTurn(): void {
    const active = activeRequestRef.current;
    if (!active) return;
    updateTurn(active.turnId, (turn) => {
      if (turn.state !== 'pending') return turn;
      return { id: turn.id, question: turn.question, state: 'cancelled' };
    });
    setAnnouncement('Cancelaste la consulta.');
    active.controller.abort();
  }

  const profile = user.data;
  const isBusy = activeTurnId !== null;
  const visibleTurns = turns;
  const questionError = errors.question
    ? errors.question.type === 'too_small'
      ? 'Escribí una pregunta de al menos 2 caracteres.'
      : errors.question.type === 'too_big'
        ? 'La pregunta puede tener hasta 500 caracteres.'
        : 'No incluyas caracteres no válidos en la pregunta.'
    : undefined;
  const questionLength = useWatch({ control, name: 'question' })?.length ?? 0;

  return (
    <main className="mx-auto flex w-full max-w-[32.5rem] flex-1 flex-col border-ink px-4 py-4 md:border-x-2 md:px-6 md:py-8">
      <header className="flex flex-col gap-1 border-b-2 border-ink pb-3 md:gap-2 md:pb-4">
        <ScreenHeading focusOnMount>Asistente</ScreenHeading>
        <p className="text-sm text-ink-muted">
          Responde solo con comercios, platos y reseñas de Cartio. Nunca inventa.
          <span className="block font-mono text-xs md:mt-2">Hasta 20 consultas por día</span>
        </p>
      </header>

      <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
        {announcement}
      </div>

      <section aria-label="Conversación" className="flex flex-1 flex-col gap-5 py-4 md:py-5">
        {visibleTurns.length === 0 && profile?.role === 'customer' && !user.isError && (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState
              icon={<Sparkles />}
              title="¿Qué querés encontrar?"
              action={
                <ul className="flex flex-wrap justify-center gap-2">
                  {starterQuestions.map((question) => (
                    <li key={question}>
                      <Button
                        variant="secondary"
                        onClick={() => {
                          setValue('question', question, { shouldValidate: true });
                          setFocus('question');
                        }}
                      >
                        {question}
                      </Button>
                    </li>
                  ))}
                </ul>
              }
            >
              Preguntá por comercios, platos o reseñas. Cada pregunta se responde por separado.
            </EmptyState>
          </div>
        )}

        {visibleTurns.length > 0 && (
          <ol className="flex flex-col gap-5">
            {visibleTurns.map((turn) => (
              <TurnView
                key={turn.id}
                turn={turn}
                onCancel={cancelActiveTurn}
                onUseQuestion={(question) => {
                  setValue('question', question, { shouldValidate: true });
                  setFocus('question');
                }}
                onRetry={(failedTurn) => {
                  if (failedTurn.state === 'error' && failedTurn.error.canRetry && !isBusy) {
                    void sendQuestion(failedTurn.question, failedTurn.id);
                  }
                }}
              />
            ))}
          </ol>
        )}

        {user.isPending && (
          <div aria-busy="true" className="flex flex-col gap-3">
            <span className="sr-only">Verificando tu cuenta…</span>
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-24 w-full" />
          </div>
        )}

        {user.isError && (
          <Banner tone="error" title="No pudimos verificar tu cuenta.">
            <Button variant="secondary" onClick={() => void user.refetch()}>
              Reintentar
            </Button>
          </Banner>
        )}

        {profile && profile.role !== 'customer' && (
          <Banner tone="neutral" announce={false} title="El asistente es para Clientes.">
            <Link
              href={routes.home}
              className="inline-flex min-h-11 items-center font-semibold text-blue underline underline-offset-2"
            >
              Ver comercios
            </Link>
          </Banner>
        )}
      </section>

      {profile?.role === 'customer' && (
        <div className="sticky bottom-[var(--bottom-nav-offset,calc(3.875rem+env(safe-area-inset-bottom)))] z-10 -mx-4 border-t-2 border-ink bg-cream px-4 pt-3 pb-2 md:bottom-0 md:mx-0 md:px-0 md:pt-4">
          <p className="mb-2 text-xs leading-snug text-ink-muted">
            Tus preguntas las procesa Groq, un proveedor externo de IA. No compartas datos
            personales.{' '}
            <Link
              href={routes.terms}
              className="font-semibold text-blue underline underline-offset-2"
            >
              Términos y privacidad
            </Link>
          </p>

          {!profile.emailVerified && (
            <p className="mb-1 text-xs text-ink-muted">
              Verificá tu email para enviar una pregunta.
            </p>
          )}

          {dailyLimitReached && (
            <p className="mb-1 text-xs font-semibold">El límite diario ya se alcanzó.</p>
          )}

          <form
            className="flex flex-col gap-1.5"
            noValidate
            onSubmit={(event) => {
              void handleSubmit(({ question }) => {
                if (!isBusy && profile.emailVerified && !dailyLimitReached) {
                  void sendQuestion(question.trim());
                }
              })(event);
            }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <label className="font-sans text-sm font-semibold" htmlFor={fieldId}>
                Tu pregunta
              </label>
              <span className="font-mono text-xs text-ink-muted">{questionLength}/500</span>
            </div>
            <p className="hidden text-xs text-ink-muted md:block" id={hintId}>
              Preguntá por un plato, un comercio o una reseña. Enter envía; Shift+Enter agrega una
              línea.
            </p>
            <div className="flex items-end gap-2">
              <textarea
                {...register('question')}
                aria-describedby={`${hintId}${questionError ? ` ${errorId}` : ''}`}
                aria-invalid={questionError ? true : undefined}
                className="field-sizing-content max-h-32 min-h-11 min-w-0 flex-1 resize-none rounded-sm border-2 border-ink bg-paper px-3 py-2.5 text-base text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-not-allowed disabled:bg-sunken disabled:text-ink-muted"
                disabled={!profile.emailVerified || dailyLimitReached}
                id={fieldId}
                maxLength={500}
                placeholder="Plato, precio o zona"
                readOnly={isBusy}
                rows={1}
                onKeyDown={(event) => {
                  if (
                    event.key === 'Enter' &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing &&
                    !isBusy
                  ) {
                    event.preventDefault();
                    void handleSubmit(({ question }) => {
                      if (profile.emailVerified && !dailyLimitReached) {
                        void sendQuestion(question.trim());
                      }
                    })();
                  }
                }}
              />
              <Button
                type="submit"
                loading={isBusy}
                disabled={!profile.emailVerified || dailyLimitReached}
              >
                Preguntar
              </Button>
            </div>
            {questionError && (
              <p className="text-sm text-error" id={errorId} role="alert">
                {questionError}
              </p>
            )}
          </form>
        </div>
      )}
    </main>
  );
}
