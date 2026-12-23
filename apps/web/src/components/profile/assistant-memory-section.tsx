'use client';

import type { AssistantFactMemory, AssistantMemory } from '@cartio/shared';
import Link from 'next/link';
import { useRef, useState } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { capitalizeLabel } from '@/lib/assistant/assistant-memory';
import {
  useAssistantMemories,
  useDeleteAllAssistantMemories,
  useDeleteAssistantMemory,
  useSetAssistantMemoryEnabled,
} from '@/lib/assistant/use-assistant-memory';
import { cn } from '@/lib/utils';

import { routes } from '@/lib/routes';

type Confirm = 'disable' | 'delete-all' | null;

function MemorySwitch({
  checked,
  disabled,
  onChange,
}: {
  checked: boolean;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby="assistant-memory-switch-label"
      aria-describedby="assistant-memory-consent"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 min-w-14 shrink-0 items-center justify-center disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className={cn(
          'flex h-7 w-12 items-center rounded-full border-2 border-ink p-0.5 motion-safe:transition-colors',
          checked ? 'justify-end bg-orange' : 'justify-start bg-sunken',
        )}
      >
        <span className="size-5 rounded-full border-2 border-ink bg-paper" />
      </span>
    </button>
  );
}

function MemoryRow({
  memory,
  onDelete,
  deleting,
}: {
  memory: AssistantMemory;
  onDelete: (memory: AssistantMemory) => void;
  deleting: boolean;
}) {
  const pending = memory.status === 'pending';
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-sans font-semibold break-words text-ink">
          {capitalizeLabel(memory.label)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {pending && <Badge variant="tag">Pendiente</Badge>}
          <p className="font-sans text-xs text-ink-muted">
            {pending
              ? 'Lo deducimos de tus preguntas; se activa si lo repetís otro día.'
              : memory.source === 'explicit'
                ? 'Lo dijiste vos.'
                : 'Lo deducimos de tus preguntas.'}
          </p>
        </div>
      </div>
      <Button
        variant="secondary"
        disabled={deleting}
        aria-label={`Borrar: ${memory.label}`}
        onClick={() => onDelete(memory)}
      >
        Borrar
      </Button>
    </li>
  );
}

function FactRow({
  fact,
  onDelete,
  deleting,
}: {
  fact: AssistantFactMemory;
  onDelete: (fact: AssistantFactMemory) => void;
  deleting: boolean;
}) {
  const pending = fact.status === 'pending';
  return (
    <li className="flex items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-sans font-semibold break-words text-ink">{fact.text}</p>
        <div className="flex flex-wrap items-center gap-2">
          {pending && <Badge variant="tag">Pendiente</Badge>}
          <p className="font-sans text-xs text-ink-muted">
            {pending
              ? 'Lo deducimos de tus preguntas; se activa si lo repetís otro día.'
              : fact.source === 'explicit'
                ? 'Lo dijiste vos.'
                : 'Lo deducimos de tus preguntas.'}
          </p>
        </div>
      </div>
      <Button
        variant="secondary"
        disabled={deleting}
        aria-label={`Borrar: ${fact.text}`}
        onClick={() => onDelete(fact)}
      >
        Borrar
      </Button>
    </li>
  );
}

/**
 * Memoria del asistente en el perfil (RN-43, HU-28). Apagada por defecto: el texto explica qué se
 * guarda, que las restricciones de salud son datos sensibles (Ley 25.326) y cómo borrarlo. Apagarla
 * borra todo lo guardado.
 */
export function AssistantMemorySection() {
  const memories = useAssistantMemories();
  const setEnabled = useSetAssistantMemoryEnabled();
  const deleteOne = useDeleteAssistantMemory();
  const deleteAll = useDeleteAllAssistantMemories();
  const [confirm, setConfirm] = useState<Confirm>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const list = memories.data;
  const enabled = list?.enabled ?? false;
  const items = list?.memories ?? [];
  const facts = list?.facts ?? [];
  const total = items.length + facts.length;
  const busy = setEnabled.isPending || deleteAll.isPending;
  const mutationError = setEnabled.error ?? deleteOne.error ?? deleteAll.error;

  function toggle(next: boolean) {
    // Apagar con preferencias guardadas las borra: se confirma antes.
    if (!next && total > 0) {
      setConfirm('disable');
      return;
    }
    setEnabled.mutate(next);
  }

  function ask(kind: Exclude<Confirm, null>, trigger: HTMLElement) {
    triggerRef.current = trigger;
    setConfirm(kind);
  }

  function confirmAction() {
    const done = () => setConfirm(null);
    if (confirm === 'disable') setEnabled.mutate(false, { onSuccess: done });
    if (confirm === 'delete-all') deleteAll.mutate(undefined, { onSuccess: done });
  }

  return (
    <section aria-labelledby="assistant-memory-heading" className="flex flex-col gap-3">
      <h2 id="assistant-memory-heading" className="font-display text-lg font-bold">
        Memoria del asistente
      </h2>

      <Card className="flex flex-col gap-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-2">
            <p id="assistant-memory-switch-label" className="font-sans font-semibold text-ink">
              Que el asistente recuerde mis preferencias
            </p>
            <div
              id="assistant-memory-consent"
              className="flex flex-col gap-2 font-sans text-sm text-ink-muted"
            >
              <p>
                Si la activás, el asistente guarda lo que contás sobre tus gustos: dieta y
                restricciones, zona y presupuesto, y los tipos de comercio que te gustan o no.
                También puede guardar frases sobre tus gustos, como "evito los lugares ruidosos".
                Las usa para entender mejor tus búsquedas y te avisa cuándo lo hace. No guarda tus
                conversaciones. Está apagada hasta que la actives.
              </p>
              <p>
                Las restricciones de salud, como ser celíaco o vegano por una condición, son datos
                sensibles (Ley 25.326). Podés ver todo lo que recuerda, borrarlo de a una o todo
                junto desde acá, y apagar la memoria cuando quieras: al apagarla se borra todo. Si
                te das de baja, también se borra.{' '}
                <Link
                  href={routes.terms}
                  className="font-semibold text-ink underline underline-offset-4"
                >
                  Más sobre tus datos
                </Link>
                .
              </p>
            </div>
          </div>
          {list && (
            <MemorySwitch
              checked={enabled}
              disabled={busy || memories.isFetching}
              onChange={toggle}
            />
          )}
        </div>

        <FormAlert error={mutationError} />

        {memories.isPending ? (
          <div aria-busy="true" className="flex flex-col gap-2">
            <span className="sr-only">Cargando la memoria del asistente…</span>
            <Skeleton className="h-11 w-full" />
          </div>
        ) : memories.isError ? (
          <div className="flex flex-col gap-3">
            <FormAlert error={memories.error} />
            <Button
              variant="secondary"
              loading={memories.isFetching}
              onClick={() => void memories.refetch()}
              className="self-start"
            >
              Reintentar
            </Button>
          </div>
        ) : !enabled ? (
          <Banner tone="neutral">La memoria está apagada: el asistente no guarda nada.</Banner>
        ) : total === 0 ? (
          <Banner tone="neutral">
            Todavía no recuerda nada. Cuando le cuentes tus gustos, los vas a ver acá.
          </Banner>
        ) : (
          <div className="flex flex-col gap-3">
            {items.length > 0 && (
              <ul
                aria-label="Preferencias que recuerda el asistente"
                className="divide-y-2 divide-line-muted rounded-md border-2 border-ink"
              >
                {items.map((memory) => (
                  <MemoryRow
                    key={memory.id}
                    memory={memory}
                    deleting={deleteOne.isPending && deleteOne.variables === memory.id}
                    onDelete={(target) => deleteOne.mutate(target.id)}
                  />
                ))}
              </ul>
            )}
            {facts.length > 0 && (
              <div className="flex flex-col gap-2">
                <h3
                  id="assistant-memory-facts-heading"
                  className="font-display text-base font-bold"
                >
                  Otras cosas que recuerdo
                </h3>
                <ul
                  aria-labelledby="assistant-memory-facts-heading"
                  className="divide-y-2 divide-line-muted rounded-md border-2 border-ink"
                >
                  {facts.map((fact) => (
                    <FactRow
                      key={fact.id}
                      fact={fact}
                      deleting={deleteOne.isPending && deleteOne.variables === fact.id}
                      onDelete={(target) => deleteOne.mutate(target.id)}
                    />
                  ))}
                </ul>
              </div>
            )}
            <Button
              variant="secondary"
              className="self-start"
              onClick={(event) => ask('delete-all', event.currentTarget)}
            >
              Borrar todo
            </Button>
          </div>
        )}
      </Card>

      <Dialog
        open={confirm !== null}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirm(null);
        }}
      >
        <DialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            triggerRef.current?.focus();
          }}
        >
          <DialogTitle>
            {confirm === 'disable' ? '¿Apagar la memoria?' : '¿Borrar todo lo que recuerda?'}
          </DialogTitle>
          <DialogDescription>
            {confirm === 'disable'
              ? 'Al apagarla se borran todas tus preferencias y frases guardadas y el asistente deja de recordar.'
              : 'Se borran todas tus preferencias y frases guardadas. La memoria sigue activada.'}{' '}
            No se puede deshacer.
          </DialogDescription>
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" loading={busy} onClick={confirmAction}>
              {confirm === 'disable' ? 'Apagar y borrar' : 'Borrar todo'}
            </Button>
            <Button variant="secondary" disabled={busy} onClick={() => setConfirm(null)}>
              Cancelar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
