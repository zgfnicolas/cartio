'use client';

import { assistantQueryRequestSchema, type AssistantQueryRequest } from '@cartio/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowUp, MapPin, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { AssistantProgress } from '@/components/assistant/assistant-progress';
import { AssistantRecommendationCard } from '@/components/assistant/assistant-recommendation-card';
import { LocationPermissionDialog } from '@/components/merchants/location-permission-dialog';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Chip, chipVariants } from '@/components/ui/chip';
import { Skeleton } from '@/components/ui/skeleton';
import {
  clarificationOptions,
  clarificationQuestion,
  REFINEMENT_LABELS,
} from '@/lib/assistant/assistant-clarification';
import { formatCriteria, formatRelaxed } from '@/lib/assistant/assistant-explanation';
import { formatAppliedFacts, formatAppliedPreferences } from '@/lib/assistant/assistant-memory';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import type { LocationErrorReason, UserLocationState } from '@/lib/merchants/use-user-location';
import { routes } from '@/lib/routes';
import { useMediaQuery } from '@/lib/use-media-query';
import { cn } from '@/lib/utils';

import { useAssistant, type SendOptions } from './assistant-provider';
import {
  availableRefinements,
  phaseMessage,
  searchSummary,
  STARTER_BATCH_COUNT,
  STARTER_ROTATION_MS,
  starterQuestionBatch,
  turnLabel,
  type AssistantTurn,
  type FollowUp,
} from './assistant-turns';

// RN-31: desde acá la web avisa cuántas consultas con respuesta quedan hoy.
const REMAINING_NOTICE_FROM = 5;

const textLink =
  'inline-flex min-h-11 items-center font-semibold text-blue underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

function assistantLocationErrorMessage(reason: LocationErrorReason): string {
  switch (reason) {
    case 'timeout':
      return 'Tardamos demasiado en obtener tu ubicación. Podés seguir preguntando sin cercanía.';
    case 'unavailable':
      return 'No pudimos obtener tu ubicación ahora. Podés seguir preguntando sin cercanía.';
    case 'insecure':
      return 'Tu navegador solo permite usar la ubicación en conexiones seguras (HTTPS). Podés seguir preguntando sin cercanía.';
  }
}

function StarterQuestions({
  onUse,
  rotate = false,
}: {
  onUse: (question: string) => void;
  rotate?: boolean;
}) {
  const [batch, setBatch] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [manualStopped, setManualStopped] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const paused = hovered || focused || manualStopped || reducedMotion;

  useEffect(() => {
    if (!rotate || paused) return;
    const timer = setTimeout(() => {
      setBatch((current) => (current + 1) % STARTER_BATCH_COUNT);
    }, STARTER_ROTATION_MS);
    return () => clearTimeout(timer);
  }, [rotate, paused, batch]);

  const questions = starterQuestionBatch(rotate ? batch : 0);
  return (
    <div
      className="flex flex-col items-start gap-2"
      onMouseEnter={rotate ? () => setHovered(true) : undefined}
      onMouseLeave={rotate ? () => setHovered(false) : undefined}
      onFocus={rotate ? () => setFocused(true) : undefined}
      onBlur={
        rotate
          ? (event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
            }
          : undefined
      }
    >
      {rotate && (
        <p role="status" className="sr-only">
          {announcement}
        </p>
      )}
      <ul className="flex flex-wrap gap-2">
        {questions.map((question) => (
          <li key={question}>
            <button
              type="button"
              className={cn(
                chipVariants({ selected: false }),
                'min-h-11 py-2 text-start whitespace-normal',
              )}
              onClick={() => onUse(question)}
            >
              {question}
            </button>
          </li>
        ))}
      </ul>
      {rotate && (
        <button
          type="button"
          className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-blue underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          onClick={() => {
            setManualStopped(true);
            setBatch((current) => (current + 1) % STARTER_BATCH_COUNT);
            setAnnouncement('Mostrando otras 3 preguntas de ejemplo.');
          }}
        >
          <RefreshCw aria-hidden="true" className="size-3.5" />
          Otras ideas
        </button>
      )}
    </div>
  );
}

// Opciones de una repregunta o refinamientos de una respuesta: botones de acción, no filtros que se
// alternan (por eso no llevan `aria-pressed`).
function FollowUpChips({
  label,
  options,
  disabled,
  onChoose,
}: {
  label: string;
  options: Array<{ key: string; text: string; followUp: FollowUp }>;
  disabled: boolean;
  onChoose: (followUp: FollowUp) => void;
}) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <li key={option.key}>
          <button
            type="button"
            className={chipVariants({ selected: false, className: 'min-h-11' })}
            disabled={disabled}
            onClick={() => onChoose(option.followUp)}
          >
            {option.text}
          </button>
        </li>
      ))}
    </ul>
  );
}

// "Usar mi ubicación" dentro de una repregunta de zona (#333): primero se pide el permiso y, con la
// ubicación lista, repite la pregunta pidiendo "cerca mío". Sin permiso o sin soporte no se ofrece.
function NearMeChip({
  locationState,
  disabled,
  onRequestLocation,
  onUseLocation,
}: {
  locationState: UserLocationState;
  disabled: boolean;
  onRequestLocation: () => void;
  onUseLocation: () => void;
}) {
  const status = locationState.status;
  if (status === 'denied' || status === 'unsupported') return null;
  if (status === 'error' && locationState.reason === 'insecure') return null;
  const ready = status === 'ready';
  return (
    <div className="flex flex-wrap gap-2">
      <button
        type="button"
        className={chipVariants({ selected: false, className: 'min-h-11' })}
        disabled={disabled || status === 'locating'}
        onClick={ready ? onUseLocation : onRequestLocation}
      >
        <MapPin aria-hidden="true" className="size-4" />
        {status === 'locating' ? 'Ubicando…' : ready ? 'Buscar cerca mío' : 'Usar mi ubicación'}
      </button>
    </div>
  );
}

function TurnView({
  turn,
  isLast,
  isBusy,
  locationState,
  onRetry,
  onFollowUp,
  onCancel,
  onUseQuestion,
  onRequestLocation,
  onRetryWithLocation,
  onNavigate,
}: {
  turn: AssistantTurn;
  isLast: boolean;
  isBusy: boolean;
  locationState: UserLocationState;
  onRetry: (turn: AssistantTurn) => void;
  onFollowUp: (turn: AssistantTurn, followUp: FollowUp) => void;
  onCancel: () => void;
  onUseQuestion: (question: string) => void;
  onRequestLocation: () => void;
  onRetryWithLocation: (turn: AssistantTurn) => void;
  onNavigate: () => void;
}) {
  const criteriaSummary = turn.state === 'reply' ? formatCriteria(turn.criteria) : undefined;
  const relaxedSummary = turn.state === 'reply' ? formatRelaxed(turn.relaxed) : undefined;
  const appliedSummary =
    turn.state === 'reply' ? formatAppliedPreferences(turn.appliedPreferences) : undefined;
  const appliedFactsSummary =
    turn.state === 'reply' ? formatAppliedFacts(turn.appliedFacts) : undefined;
  const locationStatus = locationState.status;
  return (
    <li className="flex scroll-mt-3 flex-col gap-3" data-turn-id={turn.id}>
      <div className="ml-auto max-w-[85%] rounded-md border-2 border-ink bg-ink px-3 py-2 text-white">
        <p className="sr-only">Tu pregunta</p>
        <p className="break-words">{turnLabel(turn)}</p>
      </div>

      <div aria-busy={turn.state === 'pending'} className="flex flex-col gap-3">
        {turn.state === 'pending' && (
          <AssistantProgress
            steps={turn.steps}
            status={{
              kind: 'running',
              label: turn.steps.at(-1)?.label ?? phaseMessage(undefined),
            }}
            onCancel={onCancel}
          />
        )}

        {(turn.state === 'reply' || turn.state === 'abstention') && (
          <AssistantProgress
            steps={turn.steps}
            status={{ kind: 'done', summary: searchSummary(turn.tools) }}
          />
        )}

        {turn.state === 'reply' && (
          <>
            <p className="break-words">{turn.message}</p>
            {appliedSummary && <p className="text-sm break-words text-ink">{appliedSummary}</p>}
            {appliedFactsSummary && (
              <p className="text-sm break-words text-ink">{appliedFactsSummary}</p>
            )}
            {criteriaSummary && (
              <p className="text-sm break-words text-ink-muted">{criteriaSummary}</p>
            )}
            {relaxedSummary && (
              <p className="text-sm font-semibold break-words">{relaxedSummary}</p>
            )}
            <ol aria-label="Comercios recomendados" className="flex flex-col gap-3">
              {turn.recommendations.map((card, index) => (
                <li key={card.merchantId}>
                  <AssistantRecommendationCard card={card} index={index} onNavigate={onNavigate} />
                </li>
              ))}
            </ol>
            <p className="text-xs text-ink-muted">
              Los datos de precios y puntajes salen de Cartio.
            </p>
            {isLast && (
              <FollowUpChips
                label="Afinar la respuesta"
                disabled={isBusy}
                onChoose={(followUp) => onFollowUp(turn, followUp)}
                options={availableRefinements(turn, locationStatus === 'ready').map((refine) => ({
                  key: refine,
                  text: REFINEMENT_LABELS[refine],
                  followUp: { kind: 'refine', refine },
                }))}
              />
            )}
          </>
        )}

        {turn.state === 'clarification' && (
          <>
            <AssistantProgress
              steps={turn.steps}
              status={{ kind: 'done', summary: searchSummary(turn.tools) }}
            />
            <p className="font-semibold break-words">{clarificationQuestion(turn.clarification)}</p>
            {isLast && (
              <FollowUpChips
                label="Opciones"
                disabled={isBusy}
                onChoose={(followUp) => onFollowUp(turn, followUp)}
                options={clarificationOptions(turn.clarification).map((option) => ({
                  key: option.key,
                  text: option.label,
                  followUp: { kind: 'answer', answer: option.answer, label: option.label },
                }))}
              />
            )}
            {isLast && turn.clarification.dimension === 'place' && (
              <NearMeChip
                locationState={locationState}
                disabled={isBusy}
                onRequestLocation={onRequestLocation}
                onUseLocation={() => onFollowUp(turn, { kind: 'refine', refine: 'near' })}
              />
            )}
          </>
        )}

        {turn.state === 'abstention' && (
          <>
            <p className="font-semibold">{turn.message}</p>
            {turn.reason === 'location_required' ? (
              locationStatus === 'denied' ? (
                <p className="text-sm text-ink-muted">
                  No tenemos permiso de ubicación. Habilitalo desde la configuración del navegador o
                  preguntá sin cercanía.
                </p>
              ) : locationStatus === 'unsupported' ? (
                <p className="text-sm text-ink-muted">
                  Tu navegador no permite usar la ubicación. Podés seguir preguntando sin cercanía.
                </p>
              ) : locationState.status === 'error' && locationState.reason === 'insecure' ? (
                <p className="text-sm text-ink-muted">
                  Tu navegador solo permite usar la ubicación en conexiones seguras (HTTPS). Podés
                  seguir preguntando sin cercanía.
                </p>
              ) : locationStatus === 'ready' ? (
                isLast ? (
                  <>
                    <p className="text-sm text-ink-muted">
                      Ya tenemos tu ubicación aproximada. Podés volver a buscar ahora.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="secondary"
                        disabled={isBusy}
                        onClick={() => onRetryWithLocation(turn)}
                      >
                        Buscar cerca mío
                      </Button>
                    </div>
                  </>
                ) : (
                  <p className="text-sm text-ink-muted">
                    Activaste la ubicación. Podés repetir la pregunta si querés buscar cerca tuyo.
                  </p>
                )
              ) : (
                <>
                  <p className="text-sm text-ink-muted">
                    Activala para buscar comercios cerca tuyo, o preguntá sin cercanía.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      disabled={locationStatus === 'locating'}
                      onClick={onRequestLocation}
                    >
                      {locationStatus === 'locating' ? 'Ubicando…' : 'Usar mi ubicación'}
                    </Button>
                  </div>
                </>
              )
            ) : (
              <>
                <p>No te voy a recomendar lugares que no están en el sistema.</p>
                <StarterQuestions onUse={onUseQuestion} />
                <Link href={routes.home} className={textLink} onClick={onNavigate}>
                  Buscar con filtros
                </Link>
              </>
            )}
          </>
        )}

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
                <Link href={routes.home} onClick={onNavigate}>
                  Ver comercios
                </Link>
              </Button>
            </div>
          </Banner>
        )}

        {turn.state === 'cancelled' && (
          <p className="rounded-md bg-sunken px-3 py-2.5 text-sm text-ink-muted">
            Cancelaste la consulta. Podés volver a enviarla si querés.
          </p>
        )}
      </div>
    </li>
  );
}

/**
 * La conversación del asistente dentro del panel (#269): los turnos se desplazan y el compositor
 * queda fijo al pie. El estado vive en `AssistantProvider`; acá solo el formulario y la vista.
 */
export function AssistantConversation({ onNavigate }: { onNavigate: () => void }) {
  const user = useCurrentUser();
  const { turns, isBusy, dailyLimitReached, remainingToday, announcement, location, send, cancel } =
    useAssistant();
  const [permissionDialogOpen, setPermissionDialogOpen] = useState(false);
  const fieldId = useId();
  const hintId = useId();
  const errorId = useId();
  const scrollToTurnRef = useRef<string | null>(null);
  const previousCountRef = useRef(turns.length);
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

  // Al enviar (o reintentar), la pregunta sube al inicio del panel para que se vea el comienzo de
  // la respuesta. Las fases y la respuesta no vuelven a mover la lista.
  useEffect(() => {
    const added = turns.length > previousCountRef.current ? turns.at(-1)?.id : undefined;
    previousCountRef.current = turns.length;
    const turnId = scrollToTurnRef.current ?? added;
    if (!turnId) return;
    scrollToTurnRef.current = null;
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document
      .querySelector(`[data-turn-id="${turnId}"]`)
      ?.scrollIntoView?.({ block: 'start', behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [turns]);

  function submit(question: string, options: SendOptions = {}) {
    if (options.retryTurnId) scrollToTurnRef.current = options.retryTurnId;
    void send(question, options).then((outcome) => {
      if (
        (outcome === 'reply' || outcome === 'clarification') &&
        getValues('question').trim() === question
      ) {
        reset({ question: '' });
      }
    });
  }

  function fillQuestion(question: string) {
    setValue('question', question, { shouldValidate: true });
    setFocus('question');
  }

  const profile = user.data;
  const questionError = errors.question
    ? errors.question.type === 'too_small'
      ? 'Escribí una pregunta de al menos 2 caracteres.'
      : errors.question.type === 'too_big'
        ? 'La pregunta puede tener hasta 500 caracteres.'
        : 'No incluyas caracteres no válidos en la pregunta.'
    : undefined;
  const questionLength = useWatch({ control, name: 'question' })?.length ?? 0;
  const canSend = profile?.role === 'customer' && profile.emailVerified && !dailyLimitReached;

  const handleRequestLocation = () => {
    if (location.hasGrantedPermission) {
      location.requestLocation();
      return;
    }
    setPermissionDialogOpen(true);
  };

  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="sr-only" role="status">
        {announcement}
      </div>

      <section
        aria-label="Conversación"
        className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain px-4 py-4"
      >
        {turns.length === 0 && profile?.role === 'customer' && (
          <div className="flex flex-col gap-3 py-2">
            <h3 className="font-display text-xl font-bold">¿Qué querés encontrar?</h3>
            <p className="text-sm text-ink-muted">
              Preguntá por comercios, platos o reseñas. Después podés afinar la respuesta o
              contestar lo que te repregunte.
            </p>
            <StarterQuestions onUse={fillQuestion} rotate />
          </div>
        )}

        {turns.length > 0 && (
          <ol className="flex flex-col gap-6">
            {turns.map((turn) => (
              <TurnView
                key={turn.id}
                turn={turn}
                locationState={location.state}
                onCancel={cancel}
                onNavigate={onNavigate}
                onUseQuestion={fillQuestion}
                onRequestLocation={handleRequestLocation}
                onRetryWithLocation={(failedTurn) => {
                  if (!isBusy && canSend) {
                    submit(failedTurn.question, {
                      retryTurnId: failedTurn.id,
                      followUp: failedTurn.followUp,
                    });
                  }
                }}
                isLast={turn.id === turns.at(-1)?.id}
                isBusy={isBusy || !canSend}
                // Un chip repite la pregunta original: el servidor aplica el cambio sobre su plan.
                onFollowUp={(base, followUp) => {
                  if (!isBusy && canSend) submit(base.question, { followUp });
                }}
                onRetry={(failedTurn) => {
                  if (failedTurn.state === 'error' && failedTurn.error.canRetry && !isBusy) {
                    submit(failedTurn.question, {
                      retryTurnId: failedTurn.id,
                      followUp: failedTurn.followUp,
                    });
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
            <Link href={routes.home} className={textLink} onClick={onNavigate}>
              Ver comercios
            </Link>
          </Banner>
        )}
      </section>

      {profile?.role === 'customer' && (
        <div className="shrink-0 border-t-2 border-ink bg-cream px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          {location.state.status !== 'unsupported' && location.state.status !== 'denied' && (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {location.state.status === 'ready' ? (
                <Chip selected={true} className="min-h-11" onClick={location.clearLocation}>
                  <MapPin aria-hidden="true" />
                  Ubicación activa
                </Chip>
              ) : location.state.status === 'locating' ? (
                <Chip
                  selected={false}
                  aria-busy={true}
                  className="min-h-11"
                  onClick={location.clearLocation}
                >
                  Ubicando…
                </Chip>
              ) : (
                <Chip selected={false} className="min-h-11" onClick={handleRequestLocation}>
                  <MapPin aria-hidden="true" />
                  Usar mi ubicación
                </Chip>
              )}
            </div>
          )}
          {location.state.status === 'denied' && (
            <p className="mb-2 text-xs text-ink-muted">
              Sin permiso de ubicación. El asistente sigue funcionando igual; si querés buscar cerca
              tuyo, habilitalo en la configuración del navegador.
            </p>
          )}
          {location.state.status === 'error' && (
            <Banner tone="error" title="No pudimos ubicarte" className="mb-2">
              <p className="text-sm">{assistantLocationErrorMessage(location.state.reason)}</p>
              {location.state.reason !== 'insecure' && (
                <Button variant="secondary" onClick={location.requestLocation}>
                  Reintentar
                </Button>
              )}
            </Banner>
          )}
          {!profile.emailVerified && (
            <p className="mb-1 text-xs text-ink-muted">
              Verificá tu email para enviar una pregunta.
            </p>
          )}
          {dailyLimitReached && (
            <p className="mb-1 text-xs font-semibold">El límite diario ya se alcanzó.</p>
          )}
          {!dailyLimitReached &&
            remainingToday !== null &&
            remainingToday > 0 &&
            remainingToday <= REMAINING_NOTICE_FROM && (
              <p className="mb-1 text-xs font-semibold">
                {remainingToday === 1
                  ? 'Te queda 1 consulta hoy.'
                  : `Te quedan ${remainingToday} consultas hoy.`}
              </p>
            )}

          <form
            className="flex flex-col gap-1.5"
            noValidate
            onSubmit={(event) => {
              void handleSubmit(({ question }) => {
                if (!isBusy && canSend) submit(question.trim());
              })(event);
            }}
          >
            <div className="flex items-baseline justify-between gap-3">
              <label className="font-sans text-sm font-semibold" htmlFor={fieldId}>
                Tu pregunta
              </label>
              <span className="font-mono text-xs text-ink-muted">{questionLength}/500</span>
            </div>
            <div className="flex items-end gap-2">
              <textarea
                {...register('question')}
                aria-describedby={`${hintId}${questionError ? ` ${errorId}` : ''}`}
                aria-invalid={questionError ? true : undefined}
                className="field-sizing-content max-h-28 min-h-11 min-w-0 flex-1 resize-none rounded-sm border-2 border-ink bg-paper px-3 py-2.5 text-base text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-not-allowed disabled:bg-sunken disabled:text-ink-muted"
                disabled={!canSend}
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
                      if (canSend) submit(question.trim());
                    })();
                  }
                }}
              />
              <Button
                type="submit"
                aria-label="Preguntar"
                className="size-11 shrink-0 px-0"
                loading={isBusy}
                disabled={!canSend}
              >
                <ArrowUp aria-hidden="true" />
              </Button>
            </div>
            {questionError && (
              <p className="text-sm text-error" id={errorId} role="alert">
                {questionError}
              </p>
            )}
            <p className="text-xs leading-snug text-ink-muted" id={hintId}>
              Hasta 20 consultas por día. Tus preguntas las procesa Groq, un proveedor externo de
              IA: no compartas datos personales.{' '}
              <Link
                href={routes.terms}
                className="font-semibold text-blue underline underline-offset-2"
                onClick={onNavigate}
              >
                Términos y privacidad
              </Link>
            </p>
          </form>
        </div>
      )}

      <LocationPermissionDialog
        open={permissionDialogOpen}
        onOpenChange={setPermissionDialogOpen}
        description="La usamos solo para buscar comercios cerca tuyo y mostrarte la distancia en las recomendaciones. Se redondea a unos 100 metros, viaja solo con tu pregunta y no se guarda ni se registra."
        onConfirm={location.requestLocation}
      />
    </>
  );
}
