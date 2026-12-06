'use client';

// Campo de formulario (docs/design.md › Campo de formulario): etiqueta, input, ayuda y error
// apilados con `space-1`. `Field` genera los ids con `useId` y los conecta por contexto, así un
// formulario no arma `htmlFor`, `aria-describedby` ni `aria-invalid` a mano:
//
//   <Field error={errors.email?.message}>
//     <FieldLabel>Email</FieldLabel>
//     <Input type="email" {...register('email')} />
//     <FieldDescription>Te mandamos un mail para confirmarlo.</FieldDescription>
//     <FieldError />
//   </Field>
//
// El anuncio del error al lector de pantalla sale de `aria-describedby` cuando el foco vuelve al
// campo; llevar el foco al primer campo con error lo hace el formulario.
import {
  createContext,
  useCallback,
  useContext,
  useId,
  useState,
  type ComponentProps,
} from 'react';

import { cn } from '@/lib/utils';

import { Label } from './label';

type FieldContextValue = {
  inputId: string;
  descriptionId: string;
  errorId: string;
  error: string | undefined;
  hasDescription: boolean;
  setHasDescription: (value: boolean) => void;
};

const FieldContext = createContext<FieldContextValue | null>(null);

type ControlAria = Pick<ComponentProps<'input'>, 'aria-describedby' | 'aria-invalid'>;

/**
 * Props que un control (`Input` y los que vengan) toma del `Field` que lo contiene: el id que
 * conecta la etiqueta, `aria-describedby` con la ayuda y el error, y `aria-invalid`. Fuera de un
 * `Field` devuelve los `aria-*` propios sin tocarlos.
 */
export function useFieldControl(own: ControlAria): ControlAria & { id?: string } {
  const field = useContext(FieldContext);
  if (!field) return own;

  const describedBy = [
    own['aria-describedby'],
    field.hasDescription ? field.descriptionId : undefined,
    field.error ? field.errorId : undefined,
  ]
    .filter(Boolean)
    .join(' ');

  return {
    id: field.inputId,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': field.error ? true : own['aria-invalid'],
  };
}

export type FieldProps = ComponentProps<'div'> & {
  /** Mensaje de error del campo: con mensaje, el input queda `aria-invalid` y `FieldError` lo muestra. */
  error?: string | undefined;
};

export function Field({ className, error, ...props }: FieldProps) {
  const id = useId();
  const [hasDescription, setHasDescription] = useState(false);

  return (
    <FieldContext.Provider
      value={{
        inputId: `${id}-input`,
        descriptionId: `${id}-description`,
        errorId: `${id}-error`,
        error: error || undefined,
        hasDescription,
        setHasDescription,
      }}
    >
      <div data-slot="field" className={cn('flex flex-col gap-1', className)} {...props} />
    </FieldContext.Provider>
  );
}

export function FieldLabel({ ...props }: ComponentProps<typeof Label>) {
  const field = useContext(FieldContext);
  return <Label htmlFor={field?.inputId} {...props} />;
}

export function FieldDescription({ className, ...props }: ComponentProps<'p'>) {
  const field = useContext(FieldContext);
  const setHasDescription = field?.setHasDescription;

  // Avisa al campo que hay una ayuda para que el input la sume a `aria-describedby`. La función es
  // estable: si cambiara en cada render, React la desmontaría y volvería a montar cada vez.
  const register = useCallback(
    (node: HTMLParagraphElement | null) => {
      if (!node || !setHasDescription) return;
      setHasDescription(true);
      return () => setHasDescription(false);
    },
    [setHasDescription],
  );

  return (
    <p
      data-slot="field-description"
      className={cn('font-sans text-sm text-ink-muted', className)}
      {...props}
      id={field?.descriptionId ?? props.id}
      ref={register}
    />
  );
}

/** Muestra el `error` del `Field`; sin mensaje no renderiza nada. */
export function FieldError({ className, ...props }: Omit<ComponentProps<'p'>, 'children'>) {
  const field = useContext(FieldContext);
  if (!field?.error) return null;

  return (
    <p
      data-slot="field-error"
      className={cn('font-sans text-sm text-error', className)}
      {...props}
      id={field.errorId}
    >
      {field.error}
    </p>
  );
}
