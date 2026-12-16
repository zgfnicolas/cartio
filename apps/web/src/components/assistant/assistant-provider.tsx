'use client';

import { assistantQueryRequestSchema } from '@cartio/shared';
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { ApiError } from '@/lib/api/api-error';
import { readAssistantStream } from '@/lib/assistant/assistant-stream';
import { useSession, useSessionApiClient } from '@/lib/auth/session-provider';
import { useCurrentUser } from '@/lib/auth/use-current-user';

import {
  addStatus,
  assistantErrorInfo,
  errorInfoFrom,
  phaseMessage,
  type AssistantTurn,
} from './assistant-turns';

export type SendOutcome = 'reply' | 'abstention' | 'error' | 'cancelled' | 'skipped';

type AssistantContextValue = {
  /** Si el panel está abierto. */
  open: boolean;
  setOpen: (open: boolean) => void;
  turns: AssistantTurn[];
  isBusy: boolean;
  dailyLimitReached: boolean;
  /** Lo que lee la región `aria-live` del panel. */
  announcement: string;
  send: (question: string, retryTurnId?: string) => Promise<SendOutcome>;
  cancel: () => void;
};

const AssistantContext = createContext<AssistantContextValue | null>(null);

/**
 * Conversación del asistente y estado del panel (#269). Vive acá, por encima de las pantallas y no
 * dentro del panel: cerrarlo o cambiar de pantalla no corta una consulta en curso ni borra lo que
 * se preguntó. Es solo memoria de la pestaña: no se guarda en el navegador ni en el servidor, y se
 * vacía si cambia la cuenta (el historial está fuera del MVP, docs/prd.md).
 */
export function AssistantProvider({ children }: { children: ReactNode }) {
  const client = useSessionApiClient();
  const user = useCurrentUser();
  const { status } = useSession();
  const userId = user.data?.id;

  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState(userId);
  const [turns, setTurns] = useState<AssistantTurn[]>([]);
  const [activeTurnId, setActiveTurnId] = useState<string | null>(null);
  const [dailyLimitReached, setDailyLimitReached] = useState(false);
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
    setAnnouncement('');
    setOpen(false);
  } else if (owner === undefined && userId !== undefined) {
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

  async function send(question: string, retryTurnId?: string): Promise<SendOutcome> {
    if (!userId || activeRequestRef.current) return 'skipped';
    const turnId = retryTurnId ?? crypto.randomUUID();
    const pending: AssistantTurn = { id: turnId, question, state: 'pending', steps: [], tools: [] };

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
          updateTurn(turnId, (turn) =>
            turn.state === 'pending' ? { ...turn, ...addStatus(turn, event.data) } : turn,
          );
          setAnnouncement(phaseMessage(event.data.phase, event.data.tool));
        },
        signal,
      );

      if (!mountedRef.current) return 'cancelled';
      if (terminal.event === 'error') {
        const error = assistantErrorInfo(terminal.data.code, terminal.data.status);
        updateTurn(turnId, () => ({ id: turnId, question, state: 'error', error }));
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
          state: 'reply',
          message: terminal.data.message,
          recommendations: terminal.data.recommendations,
          criteria: terminal.data.criteria,
          ...trace(turn),
        }));
        setAnnouncement('Llegó una respuesta con referencias de Cartio.');
        return 'reply';
      }
      // Transitorio (#278, fase 1): la repregunta todavía no se muestra; la fase 4 la convierte en un turno.
      if (terminal.event === 'clarification') throw new ApiError(502, 'invalid_response');
      updateTurn(turnId, (turn) => ({
        id: turnId,
        question,
        state: 'abstention',
        message: terminal.data.message,
        ...trace(turn),
      }));
      setAnnouncement(terminal.data.message);
      return 'abstention';
    } catch (error) {
      if (!mountedRef.current || controller.signal.aborted) return 'cancelled';
      const info = errorInfoFrom(error);
      updateTurn(turnId, () => ({ id: turnId, question, state: 'error', error: info }));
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
        ? { id: turn.id, question: turn.question, state: 'cancelled' }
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
        announcement,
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
