'use client';

import { assistantQueryRequestSchema, type MerchantLocation } from '@cartio/shared';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { readAssistantStream } from '@/lib/assistant/assistant-stream';
import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import type { ApproximateAreaSummary } from '@/lib/merchants/corrientes-zones';
import {
  EnsureUserLocationProvider,
  useSharedUserLocation,
} from '@/lib/merchants/user-location-context';

import { clarificationQuestion } from '@/lib/assistant/assistant-clarification';

import {
  addStatus,
  assistantErrorInfo,
  buildHistory,
  errorInfoFrom,
  phaseMessage,
  type AssistantTurn,
  type FollowUp,
} from './assistant-turns';

export type SendOutcome =
  'reply' | 'abstention' | 'clarification' | 'error' | 'cancelled' | 'skipped';

type AssistantContextValue = {
  /** Si el panel está abierto. */
  open: boolean;
  setOpen: (open: boolean) => void;
  turns: AssistantTurn[];
  isBusy: boolean;
  dailyLimitReached: boolean;
  /** Consultas con respuesta que le quedan hoy, según el último evento terminal (RN-31); `null` si no se sabe. */
  remainingToday: number | null;
  /** Lo que lee la región `aria-live` del panel. */
  announcement: string;
  /** Zona aproximada compartida con `TopNav` (`RNF-09`, solo en memoria). */
  activeLocation: MerchantLocation | null;
  areaSummary: ApproximateAreaSummary;
  openAreaSelector: (options?: { onClosed?: (() => void) | undefined }) => void;
  clearArea: () => void;
  send: (question: string, options?: SendOptions) => Promise<SendOutcome>;
  cancel: () => void;
};

export type SendOptions = {
  /** El turno fallido que se reintenta: se reemplaza en su lugar. */
  retryTurnId?: string | undefined;
  /** Un chip: la repregunta que se contesta o el refinamiento de la respuesta anterior (#278). */
  followUp?: FollowUp | undefined;
};

const AssistantContext = createContext<AssistantContextValue | null>(null);

/**
 * Conversación del asistente y estado del panel (#269). Vive acá, por encima de las pantallas y no
 * dentro del panel: cerrarlo o cambiar de pantalla no corta una consulta en curso ni borra lo que
 * se preguntó. Es solo memoria de la pestaña: no se guarda en el navegador ni en el servidor, y se
 * vacía si cambia la cuenta (el historial está fuera del MVP, docs/prd.md).
 */
export function AssistantProvider({ children }: { children: ReactNode }) {
  return (
    <EnsureUserLocationProvider>
      <AssistantProviderInner>{children}</AssistantProviderInner>
    </EnsureUserLocationProvider>
  );
}

function AssistantProviderInner({ children }: { children: ReactNode }) {
  const client = useSessionApiClient();
  const user = useCurrentUser();
  const { status } = useSession();
  const userId = user.data?.id;
  const { activeLocation, areaSummary, openAreaSelector, clearArea } = useSharedUserLocation();

  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState(userId);
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [dailyLimitReached, setDailyLimitReached] = useState(false);
  const [remainingToday, setRemainingToday] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const activeRequestRef = useRef<{ turnId: string; controller: AbortController } | null>(null);
  const mountedRef = useRef(false);

  // La conversación es de una cuenta: se vacía si el perfil pasa a ser el de otra persona o si se
  // cierra la sesión. Que el perfil falte un instante (la caché se limpia al renovar la sesión) no
  // cuenta: la misma cuenta conserva lo que preguntó y su consulta en curso.
  const switchedAccount = owner !== undefined && userId !== undefined && owner !== userId;
  const signedOut = owner !== undefined && status === 'visitor';
  if (switchedAccount || signedOut) {
    setOwner(signedOut ? undefined : userId);
    setTurns([]);
    setActiveTurnId(null);
    setDailyLimitReached(false);
    setRemainingToday(null);
    setAnnouncement('');
    setOpen(false);
  } else if (owner === undefined && userId !== undefined && status !== 'visitor') {
    setOwner(userId);
  }

  // Al cambiar de dueño se corta la consulta de la cuenta anterior y se libera el envío.
  useEffect(() => {
    return () => {
      activeRequestRef.current?.controller.abort();
      activeRequestRef.current = null;
    };
  }, [owner]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const updateTurn = (id: string, update: (turn: AssistantTurn) => AssistantTurn) => {
    setTurns((current) => current.map((turn) => (turn.id === id ? update(turn) : turn)));
  };

  async function send(question: string, options: SendOptions = {}): Promise<SendOutcome> {
    if (!userId || activeRequestRef.current) return 'skipped';
    const { retryTurnId, followUp } = options;
    const turnId = retryTurnId ?? crypto.randomUUID();
    const pending: AssistantTurn = {
      id: turnId,
      question,
      followUp,
      state: 'pending',
      steps: [],
      tools: [],
    };
    // Las vueltas que vinieron antes de esta (al reintentar, las anteriores al turno que falló).
    const retryIndex = retryTurnId ? turns.findIndex((turn) => turn.id === retryTurnId) : -1;
    const history = buildHistory(retryIndex >= 0 ? turns.slice(0, retryIndex) : turns);

    setTurns((current) =>
      retryTurnId
        ? current.map((turn) => (turn.id === turnId ? pending : turn))
        : [...current, pending],
    );
    setActiveTurnId(turnId);
    setAnnouncement('Enviando la pregunta al asistente.');

    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(75_000)]);
    activeRequestRef.current = { turnId, controller };

    const locationForQuery = activeLocation ?? undefined;

    try {
      const response = await client.postStream('/assistant/queries', {
        request: assistantQueryRequestSchema,
        body: {
          question,
          ...(locationForQuery && { location: locationForQuery }),
          ...(history.length > 0 && { history }),
          ...(followUp?.kind === 'answer' && { clarificationAnswer: followUp.answer }),
          ...(followUp?.kind === 'refine' && { refine: followUp.refine }),
        },
        signal,
      });
      const terminal = await readAssistantStream(
        response,
        (event) => {
          if (!mountedRef.current) return;
          updateTurn(turnId, (turn) =>
            turn.state === 'pending' ? { ...turn, ...addStatus(turn, event.data) } : turn,
          );
          setAnnouncement(phaseMessage(event.data.phase, event.data.tool));
        },
        signal,
      );

      if (!mountedRef.current) return 'cancelled';
      if (terminal.event !== 'error' && terminal.data.remainingToday !== undefined) {
        setRemainingToday(terminal.data.remainingToday);
      }
      if (terminal.event === 'error') {
        const error = assistantErrorInfo(terminal.data.code, terminal.data.status);
        updateTurn(turnId, () => ({ id: turnId, question, followUp, state: 'error', error }));
        setAnnouncement(error.dailyLimit ? error.message : '');
        if (error.dailyLimit) setDailyLimitReached(true);
        return 'error';
      }
      const trace = (turn: AssistantTurn) =>
        turn.state === 'pending'
          ? { steps: turn.steps, tools: turn.tools }
          : { steps: [], tools: [] };
      if (terminal.event === 'reply') {
        updateTurn(turnId, (turn) => ({
          id: turnId,
          question,
          followUp,
          state: 'reply',
          message: terminal.data.message,
          recommendations: terminal.data.recommendations,
          criteria: terminal.data.criteria,
          relaxed: terminal.data.relaxed,
          appliedPreferences: terminal.data.appliedPreferences,
          appliedFacts: terminal.data.appliedFacts,
          ...trace(turn),
        }));
        setAnnouncement('Llegó una respuesta con referencias de Cartio.');
        return 'reply';
      }
      if (terminal.event === 'clarification') {
        const clarification = terminal.data;
        updateTurn(turnId, (turn) => ({
          id: turnId,
          question,
          followUp,
          state: 'clarification',
          clarification,
          ...trace(turn),
        }));
        setAnnouncement(clarificationQuestion(clarification));
        return 'clarification';
      }
      updateTurn(turnId, (turn) => ({
        id: turnId,
        question,
        followUp,
        state: 'abstention',
        message: terminal.data.message,
        ...(terminal.data.reason && { reason: terminal.data.reason }),
        ...trace(turn),
      }));
      setAnnouncement(terminal.data.message);
      return 'abstention';
    } catch (error) {
      if (!mountedRef.current || controller.signal.aborted) return 'cancelled';
      const info = errorInfoFrom(error);
      updateTurn(turnId, () => ({
        id: turnId,
        question,
        followUp,
        state: 'error',
        error: info,
      }));
      setAnnouncement(info.dailyLimit ? info.message : '');
      if (info.dailyLimit) setDailyLimitReached(true);
      return 'error';
    } finally {
      if (activeRequestRef.current?.turnId === turnId) activeRequestRef.current = null;
      if (mountedRef.current) setActiveTurnId((active) => (active === turnId ? null : active));
    }
  }

  function cancel(): void {
    const active = activeRequestRef.current;
    if (!active) return;
    updateTurn(active.turnId, (turn) =>
      turn.state === 'pending'
        ? { id: turn.id, question: turn.question, followUp: turn.followUp, state: 'cancelled' }
        : turn,
    );
    setAnnouncement('Cancelaste la consulta.');
    active.controller.abort();
  }

  return (
    <AssistantContext.Provider
      value={{
        open,
        setOpen,
        turns,
        isBusy: activeTurnId !== null,
        dailyLimitReached,
        remainingToday,
        announcement,
        activeLocation,
        areaSummary,
        openAreaSelector,
        clearArea,
        send,
        cancel,
      }}
    >
      {children}
    </AssistantContext.Provider>
  );
}

export function useAssistant(): AssistantContextValue {
  const value = useContext(AssistantContext);
  if (!value) throw new Error('useAssistant se usa dentro de AssistantProvider');
  return value;
}

/** Versión opcional para componentes que también se renderizan aislados sin `AssistantProvider`. */
export function useOptionalAssistant(): AssistantContextValue | null {
  return useContext(AssistantContext);
}
