'use client';

import type { ProfileResponse } from '@cartio/shared';
import { Check } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react';

import { FormAlert } from '@/components/auth/form-alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { PrepareImage } from '@/lib/images/prepare-image';
import { useProfilePhoto } from '@/lib/profile/use-profile-photo';
import { cn } from '@/lib/utils';

import { UserAvatar } from './user-avatar';

// Lo que acepta la API (RN-17). En iOS, además, hace que las fotos HEIC lleguen como JPEG.
const acceptedTypes = 'image/jpeg,image/png,image/webp';

export type ProfilePhotoProps = {
  profile: ProfileResponse;
  prepareImage?: PrepareImage | undefined;
  /** Etiqueta del rol (#369); en el celular es el único lugar donde se ve. */
  roleBadge?: ReactNode;
};

/**
 * Foto de perfil (plan #74, decisiones 3 a 6 y 12): el avatar, un input de archivo con una etiqueta
 * que se ve como botón, y "Quitar foto" con confirmación. El progreso se anuncia en una región viva.
 */
export function ProfilePhoto({ profile, prepareImage, roleBadge }: ProfilePhotoProps) {
  const { upload, remove } = useProfilePhoto(prepareImage ? { prepareImage } : {});
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const hasPhoto = profile.photoUrl !== null;
  const busy = upload.isPending || remove.isPending;

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Se vacía para que elegir el mismo archivo otra vez (después de un error) dispare el cambio.
    event.target.value = '';
    if (!file) return;
    remove.reset();
    upload.mutate(file);
  }

  function confirmRemoval() {
    upload.reset();
    remove.mutate(undefined, { onSuccess: () => setConfirmOpen(false) });
  }

  const status = upload.isPending
    ? 'Subiendo tu foto…'
    : upload.isSuccess
      ? 'Guardamos tu foto'
      : remove.isSuccess
        ? 'Quitamos tu foto'
        : '';

  return (
    <Card asChild>
      <section aria-labelledby="profile-photo-heading">
        {/* U2: el avatar, el nombre, el email y si está verificado (RN-22). */}
        {/* En la columna angosta de las pantallas anchas, el avatar va arriba del nombre. */}
        <div className="flex items-center gap-4 lg:flex-col lg:items-start">
          <UserAvatar name={profile.name} photoUrl={profile.photoUrl} alt="Tu foto de perfil" />
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="profile-photo-heading" className="font-display text-xl font-bold break-words">
              {profile.name}
            </h2>
            {roleBadge && <div className="self-start">{roleBadge}</div>}
            <p className="font-sans text-sm break-all text-ink-muted">{profile.email}</p>
            {profile.emailVerified ? (
              <Badge variant="default" className="self-start text-success">
                <Check aria-hidden="true" className="size-3.5" />
                Email verificado
              </Badge>
            ) : (
              <p className="font-sans text-xs text-ink-muted">Email sin verificar</p>
            )}
          </div>
        </div>

        {/* La foto se cambia desde acá: el tablero no la dibuja, pero la API la tiene (#40). */}
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            <div>
              {/* El input queda accesible por teclado; la etiqueta es lo que se ve. */}
              <input
                ref={inputRef}
                id={inputId}
                type="file"
                accept={acceptedTypes}
                disabled={busy}
                onChange={choosePhoto}
                className="peer sr-only"
              />
              <label
                htmlFor={inputId}
                className={cn(
                  buttonVariants({ variant: 'secondary' }),
                  'cursor-pointer',
                  'peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue',
                  'peer-disabled:pointer-events-none peer-disabled:bg-sunken peer-disabled:text-ink-muted peer-disabled:shadow-none',
                )}
              >
                {hasPhoto ? 'Cambiar foto' : 'Agregar foto'}
              </label>
            </div>

            {/*
              El diálogo queda montado aunque ya no haya foto: al quitarla, la caché cambia antes de
              que se cierre, y así llega a mover el foco al cerrarse.
            */}
            <Dialog
              open={confirmOpen}
              onOpenChange={(open) => {
                setConfirmOpen(open);
                if (open) remove.reset();
              }}
            >
              {hasPhoto ? (
                <DialogTrigger asChild>
                  <Button variant="secondary" disabled={busy}>
                    Quitar foto
                  </Button>
                </DialogTrigger>
              ) : null}
              <DialogContent
                onCloseAutoFocus={(event) => {
                  // Si la foto se quitó, el disparador ya no existe: el foco va al input de archivo.
                  if (remove.isSuccess) {
                    event.preventDefault();
                    inputRef.current?.focus();
                  }
                }}
              >
                <DialogHeader>
                  <DialogTitle>¿Quitar tu foto?</DialogTitle>
                  <DialogDescription>
                    En tu perfil va a aparecer la inicial de tu nombre.
                  </DialogDescription>
                </DialogHeader>
                <FormAlert error={remove.error} />
                <DialogFooter>
                  <DialogClose asChild>
                    <Button variant="secondary">Cancelar</Button>
                  </DialogClose>
                  <Button variant="destructive" loading={remove.isPending} onClick={confirmRemoval}>
                    Quitar foto
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <p className="font-sans text-sm text-ink-muted">
          JPG, PNG o WebP. La recortamos cuadrada y la achicamos antes de subirla.
        </p>

        {/* Región viva montada desde el principio, para que el lector anuncie el progreso. */}
        <p role="status" className="font-sans text-sm font-semibold empty:sr-only">
          {status}
        </p>
        <FormAlert error={upload.error} />
      </section>
    </Card>
  );
}
