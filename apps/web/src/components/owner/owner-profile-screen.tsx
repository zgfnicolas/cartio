'use client';

import {
  imageContentTypeSchema,
  openingHoursListSchema,
  openingHoursSchema,
  updateMerchantProfileRequestSchema,
  type MerchantProfileResponse,
  type OpeningHours,
  type UpdateMerchantProfileRequest,
} from '@cartio/shared';
import Link from 'next/link';
import Image from 'next/image';
import { useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ApiError } from '@/lib/api/api-error';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useMerchantMemberships } from '@/lib/cashier/use-merchant-memberships';
import { maxImageBytes } from '@/lib/images/prepare-image';
import { useOwnerProfile } from '@/lib/owner/use-owner-profile';
import { merchantPath, ownerPanelPath, routes } from '@/lib/routes';
import { OwnerMenuScreen } from './owner-menu-screen';
import { OwnerPanelLayout } from './owner-panel-layout';
import { OwnerProgramScreen } from './owner-program-screen';

const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const services = [
  ['takeaway', 'Para llevar'],
  ['delivery', 'Delivery'],
  ['wifi', 'Wi-Fi'],
  ['outdoor_seating', 'Mesas afuera'],
  ['accessible', 'Accesible'],
  ['parking', 'Estacionamiento'],
] as const;
const payments = [
  ['cash', 'Efectivo'],
  ['debit', 'Débito'],
  ['credit', 'Crédito'],
  ['transfer', 'Transferencia o QR'],
] as const;

function accessDenied(error: unknown) {
  return error instanceof ApiError && [401, 403, 404].includes(error.status);
}

type OwnerFormValues = {
  description: string;
  address: string;
  phone: string;
  instagram: string;
  priceRange: number;
  services: MerchantProfileResponse['services'];
  paymentMethods: MerchantProfileResponse['paymentMethods'];
  openingHours: OpeningHours[];
};

export function OwnerProfileScreen({
  merchantId,
  section = 'profile',
}: {
  merchantId?: string;
  section?: 'profile' | 'menu' | 'program';
}) {
  const user = useCurrentUser();
  const memberships = useMerchantMemberships(
    user.data?.role === 'customer' && user.data.emailVerified,
  );
  if (user.isError && (!user.data || accessDenied(user.error)))
    return <p role="alert">No pudimos cargar tu sesión.</p>;
  if (!user.data) return <p role="status">Cargando…</p>;
  if (!user.data.emailVerified || user.data.role !== 'customer')
    return <p>Verificá tu email para acceder al panel.</p>;
  if (memberships.isPending) return <p role="status">Cargando comercios…</p>;
  if (memberships.isError && (!memberships.data || accessDenied(memberships.error)))
    return (
      <div>
        <p role="alert">No pudimos cargar tus comercios.</p>
        <Button onClick={() => void memberships.refetch()}>Reintentar</Button>
      </div>
    );
  const owned = (memberships.data?.items ?? []).filter((item) => item.role === 'owner');
  if (!merchantId)
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
        <h1 className="font-display text-3xl font-bold">Elegí un comercio</h1>
        {owned.length === 0 && <p>No tenés comercios asignados como dueño.</p>}
        {owned.map((item) =>
          item.active ? (
            <Link
              key={item.merchantId}
              href={ownerPanelPath(item.merchantId)}
              className="rounded-md border-2 border-ink bg-paper p-4 font-semibold"
            >
              {item.name}
            </Link>
          ) : (
            <p key={item.merchantId}>{item.name} · Comercio desactivado</p>
          ),
        )}
      </main>
    );
  if (!owned.some((item) => item.merchantId === merchantId.toLowerCase() && item.active)) {
    return (
      <main className="p-6">
        <p>No tenés acceso a este comercio.</p>
        <Link href="/panel">Ver mis comercios</Link>
      </main>
    );
  }
  return (
    <OwnerProfileLoader key={merchantId} merchantId={merchantId.toLowerCase()} section={section} />
  );
}

function OwnerProfileLoader({
  merchantId,
  section,
}: {
  merchantId: string;
  section: 'profile' | 'menu' | 'program';
}) {
  const owner = useOwnerProfile(merchantId);
  if (owner.profile.isPending) return <p role="status">Cargando perfil…</p>;
  if (owner.profile.isError && (!owner.profile.data || accessDenied(owner.profile.error)))
    return (
      <div>
        <p role="alert">No pudimos cargar el perfil.</p>
        <Button onClick={() => void owner.profile.refetch()}>Reintentar</Button>
      </div>
    );
  if (!owner.profile.data) return <p role="status">Cargando perfil…</p>;
  if (section !== 'profile') {
    const { name, slug } = owner.profile.data;
    return (
      <OwnerPanelLayout merchantId={merchantId} name={name} section={section}>
        <main className="flex min-w-0 flex-1 flex-col gap-5 pb-4">
          {section === 'menu' ? (
            <OwnerMenuScreen merchantId={merchantId} slug={slug} />
          ) : (
            <OwnerProgramScreen merchantId={merchantId} />
          )}
        </main>
      </OwnerPanelLayout>
    );
  }
  return <OwnerProfileForm initial={owner.profile.data} owner={owner} />;
}

function OwnerProfileForm({
  initial,
  owner,
}: {
  initial: MerchantProfileResponse;
  owner: ReturnType<typeof useOwnerProfile>;
}) {
  const instagramKey =
    Object.keys(initial.socialLinks).find((key) => key.toLowerCase() === 'instagram') ??
    'instagram';
  const { register, control, setValue, handleSubmit } = useForm<OwnerFormValues>({
    defaultValues: {
      description: initial.description ?? '',
      address: initial.address,
      phone: initial.phone ?? '',
      instagram: initial.socialLinks[instagramKey] ?? '',
      priceRange: initial.priceRange,
      services: initial.services,
      paymentMethods: initial.paymentMethods,
      openingHours: initial.openingHours,
    },
  });
  const description = useWatch({ control, name: 'description' });
  const address = useWatch({ control, name: 'address' });
  const phone = useWatch({ control, name: 'phone' });
  const instagram = useWatch({ control, name: 'instagram' });
  const priceRange = useWatch({ control, name: 'priceRange' });
  const selectedServices = useWatch({ control, name: 'services' });
  const selectedPayments = useWatch({ control, name: 'paymentMethods' });
  const hours = useWatch({ control, name: 'openingHours' });
  const setHours = (value: OpeningHours[]) =>
    setValue('openingHours', value, { shouldDirty: true });
  const [savedProfile, setSavedProfile] = useState(initial);
  const [savedHours, setSavedHours] = useState(initial.openingHours);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [accessRevoked, setAccessRevoked] = useState(false);
  const [imageMessages, setImageMessages] = useState<
    Partial<Record<'logo' | 'cover', { text: string; error: boolean }>>
  >({});
  const [imagePreviews, setImagePreviews] = useState<Partial<Record<'logo' | 'cover', string>>>({});
  const [readingImage, setReadingImage] = useState(false);
  const imageLock = useRef(false);
  const busy =
    readingImage || owner.update.isPending || owner.hours.isPending || owner.image.isPending;
  const overlaps = hours.map((slot, index) =>
    hours.findIndex(
      (other, otherIndex) =>
        otherIndex !== index &&
        openingHoursSchema.safeParse(slot).success &&
        openingHoursSchema.safeParse(other).success &&
        !openingHoursListSchema.safeParse([slot, other]).success,
    ),
  );
  const [showHoursErrors, setShowHoursErrors] = useState(false);

  async function save() {
    setError('');
    setMessage('');
    const candidate = {
      description: description.trim() || null,
      address,
      phone: phone.trim() || null,
      socialLinks: {
        ...savedProfile.socialLinks,
        ...(instagram.trim() ? { [instagramKey]: instagram.trim() } : {}),
      },
      priceRange,
      services: selectedServices,
      paymentMethods: selectedPayments,
    };
    if (!instagram.trim()) delete candidate.socialLinks[instagramKey];
    const patch: UpdateMerchantProfileRequest = {};
    for (const key of Object.keys(candidate) as Array<keyof typeof candidate>) {
      if (JSON.stringify(candidate[key]) !== JSON.stringify(savedProfile[key]))
        Object.assign(patch, { [key]: candidate[key] });
    }
    const parsedHours = openingHoursListSchema.safeParse(hours);
    if (!parsedHours.success) {
      setShowHoursErrors(true);
      setError('Revisá los horarios. Las franjas deben ser válidas y no pueden superponerse.');
      return;
    }
    setShowHoursErrors(false);
    const parsedPatch = Object.keys(patch).length
      ? updateMerchantProfileRequestSchema.safeParse(patch)
      : null;
    if (parsedPatch && !parsedPatch.success) {
      setError('Revisá los datos del perfil y la dirección de Instagram.');
      return;
    }
    let profileSaved = false;
    try {
      if (parsedPatch?.success) {
        const result = await owner.update.mutateAsync(parsedPatch.data);
        setSavedProfile(result);
        profileSaved = true;
      }
      if (JSON.stringify(hours) !== JSON.stringify(savedHours)) {
        const result = await owner.hours.mutateAsync(hours);
        setSavedHours(result.openingHours);
      }
      setMessage('Guardamos los cambios.');
    } catch (saveError) {
      if (accessDenied(saveError)) {
        setAccessRevoked(true);
        return;
      }
      setError(
        profileSaved
          ? 'Guardamos el perfil. No pudimos guardar los horarios; reintentá.'
          : 'No pudimos guardar los cambios. Reintentá.',
      );
    }
  }

  async function upload(file: File | undefined, kind: 'logo' | 'cover') {
    if (!file || imageLock.current) return;
    imageLock.current = true;
    setReadingImage(true);
    setImageMessages((previous) => ({ ...previous, [kind]: undefined }));
    try {
      if (
        file.size > 0 &&
        file.size <= maxImageBytes &&
        imageContentTypeSchema.safeParse(file.type).success
      ) {
        const preview = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === 'string'
              ? resolve(reader.result)
              : reject(new Error('No pudimos leer la imagen.'));
          reader.onerror = () => reject(new Error('No pudimos leer la imagen.'));
          reader.readAsDataURL(file);
        });
        setImagePreviews((previous) => ({ ...previous, [kind]: preview }));
      }
      await owner.image.mutateAsync({ file, kind });
      setImagePreviews((previous) => ({ ...previous, [kind]: undefined }));
      setImageMessages((previous) => ({
        ...previous,
        [kind]: { text: 'Guardamos la imagen.', error: false },
      }));
    } catch (uploadError) {
      if (accessDenied(uploadError)) {
        setAccessRevoked(true);
        return;
      }
      setImageMessages((previous) => ({
        ...previous,
        [kind]: {
          text: uploadError instanceof Error ? uploadError.message : 'No pudimos subir la imagen.',
          error: true,
        },
      }));
    } finally {
      imageLock.current = false;
      setReadingImage(false);
    }
  }

  if (accessRevoked) {
    return (
      <main className="p-6">
        <p role="alert">Ya no tenés acceso a este comercio.</p>
        <Link href="/panel">Ver mis comercios</Link>
      </main>
    );
  }

  return (
    <OwnerPanelLayout merchantId={initial.id} name={initial.name} section="profile">
      <main className="flex min-w-0 flex-1 flex-col gap-5 pb-4">
        <Link href="/panel">Cambiar de comercio</Link>
        <h1 className="font-display text-3xl font-bold">Perfil y horarios</h1>
        <p>Lo que ven tus clientes en la ficha del comercio.</p>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="secondary">
            <Link href={merchantPath(initial.slug)}>Ver ficha</Link>
          </Button>
          <Button type="submit" form="owner-profile-form" loading={busy}>
            Guardar cambios
          </Button>
          <Link href={routes.cashier}>Abrir Modo caja</Link>
        </div>
        {message && <p role="status">{message}</p>}
        {error && <p role="alert">{error}</p>}
        <form id="owner-profile-form" onSubmit={(event) => void handleSubmit(save)(event)}>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <h2 className="font-display text-xl font-bold">Imágenes</h2>
              <p>JPG, PNG o WebP de hasta 2 MB.</p>
              {(['logo', 'cover'] as const).map((kind) => (
                <div key={kind} className="flex flex-col gap-2">
                  <label htmlFor={`owner-image-${kind}`}>
                    {kind === 'logo' ? 'Logo' : 'Portada'}
                  </label>
                  {imagePreviews[kind] && (
                    <span>
                      Vista previa sin confirmar
                      <Image
                        src={imagePreviews[kind]}
                        alt=""
                        width={144}
                        height={96}
                        unoptimized
                        className="h-24 w-36 object-cover"
                      />
                    </span>
                  )}
                  {(kind === 'logo'
                    ? owner.profile.data?.logoUrl
                    : owner.profile.data?.coverUrl) && (
                    <div>
                      <p>Imagen publicada</p>
                      <Image
                        src={
                          (kind === 'logo'
                            ? owner.profile.data?.logoUrl
                            : owner.profile.data?.coverUrl) ?? ''
                        }
                        alt=""
                        width={144}
                        height={96}
                        className="h-24 w-36 object-cover"
                      />
                    </div>
                  )}
                  <input
                    id={`owner-image-${kind}`}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={busy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = '';
                      void upload(file, kind);
                    }}
                  />
                  {imageMessages[kind] && (
                    <p role={imageMessages[kind]?.error ? 'alert' : 'status'}>
                      {imageMessages[kind]?.text}
                    </p>
                  )}
                </div>
              ))}
              <label>
                Descripción
                <textarea
                  {...register('description')}
                  className="w-full border-2 border-ink p-2"
                  value={description}
                  onChange={(e) => setValue('description', e.target.value, { shouldDirty: true })}
                />
              </label>
              <label>
                Dirección
                <input
                  {...register('address')}
                  className="w-full border-2 border-ink p-2"
                  value={address}
                  onChange={(e) => setValue('address', e.target.value, { shouldDirty: true })}
                />
              </label>
              <label>
                Rango de precio
                <select
                  {...register('priceRange')}
                  className="w-full border-2 border-ink p-2"
                  value={priceRange}
                  onChange={(e) =>
                    setValue('priceRange', Number(e.target.value), { shouldDirty: true })
                  }
                >
                  {[1, 2, 3, 4].map((n) => (
                    <option key={n} value={n}>
                      {'$'.repeat(n)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Teléfono
                <input
                  {...register('phone')}
                  className="w-full border-2 border-ink p-2"
                  value={phone}
                  onChange={(e) => setValue('phone', e.target.value, { shouldDirty: true })}
                />
              </label>
              <label>
                Instagram
                <input
                  {...register('instagram')}
                  className="w-full border-2 border-ink p-2"
                  value={instagram}
                  onChange={(e) => setValue('instagram', e.target.value, { shouldDirty: true })}
                />
              </label>
              <fieldset>
                <legend>Servicios</legend>
                {services.map(([value, label]) => (
                  <label key={value} className="flex gap-2">
                    <input
                      type="checkbox"
                      checked={selectedServices.includes(value)}
                      onChange={(e) =>
                        setValue(
                          'services',
                          e.target.checked
                            ? [...selectedServices, value]
                            : selectedServices.filter((item) => item !== value),
                          { shouldDirty: true },
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
              <fieldset>
                <legend>Medios de pago</legend>
                {payments.map(([value, label]) => (
                  <label key={value} className="flex gap-2">
                    <input
                      type="checkbox"
                      checked={selectedPayments.includes(value)}
                      onChange={(e) =>
                        setValue(
                          'paymentMethods',
                          e.target.checked
                            ? [...selectedPayments, value]
                            : selectedPayments.filter((item) => item !== value),
                          { shouldDirty: true },
                        )
                      }
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            </Card>
            <Card>
              <h2 className="font-display text-xl font-bold">Horarios</h2>
              <p>Una franja puede pasar la medianoche. Para abrir 24 horas, cargá 00:00 a 00:00.</p>
              {days.map((day, dayOfWeek) => (
                <fieldset key={day}>
                  <legend className="font-bold">{day}</legend>
                  {hours.map(
                    (slot, index) =>
                      slot.dayOfWeek === dayOfWeek && (
                        <div key={index} className="flex flex-wrap items-center gap-2">
                          <label>
                            Apertura
                            <input
                              {...register(`openingHours.${index}.opensAt`)}
                              type="time"
                              aria-invalid={(showHoursErrors && overlaps[index]! >= 0) || undefined}
                              aria-describedby={
                                showHoursErrors && overlaps[index]! >= 0
                                  ? `hours-overlap-${index}`
                                  : undefined
                              }
                              className={
                                showHoursErrors && overlaps[index]! >= 0
                                  ? 'border-2 border-error'
                                  : 'border-2 border-ink'
                              }
                              value={slot.opensAt}
                              onChange={(e) =>
                                setHours(
                                  hours.map((item, i) =>
                                    i === index ? { ...item, opensAt: e.target.value } : item,
                                  ),
                                )
                              }
                            />
                          </label>
                          <label>
                            Cierre
                            <input
                              {...register(`openingHours.${index}.closesAt`)}
                              type="time"
                              aria-invalid={(showHoursErrors && overlaps[index]! >= 0) || undefined}
                              aria-describedby={
                                showHoursErrors && overlaps[index]! >= 0
                                  ? `hours-overlap-${index}`
                                  : undefined
                              }
                              className={
                                showHoursErrors && overlaps[index]! >= 0
                                  ? 'border-2 border-error'
                                  : 'border-2 border-ink'
                              }
                              value={slot.closesAt}
                              onChange={(e) =>
                                setHours(
                                  hours.map((item, i) =>
                                    i === index ? { ...item, closesAt: e.target.value } : item,
                                  ),
                                )
                              }
                            />
                          </label>
                          <Button
                            variant="secondary"
                            onClick={() => setHours(hours.filter((_, i) => i !== index))}
                          >
                            Quitar franja
                          </Button>
                          {showHoursErrors && overlaps[index]! >= 0 && (
                            <p id={`hours-overlap-${index}`} role="alert">
                              Esta franja se superpone con {hours[overlaps[index]!]!.opensAt} a{' '}
                              {hours[overlaps[index]!]!.closesAt} del{' '}
                              {days[hours[overlaps[index]!]!.dayOfWeek]}.
                            </p>
                          )}
                          {slot.opensAt === '00:00' && slot.closesAt === '00:00' ? (
                            <span>Abierto 24 h</span>
                          ) : slot.closesAt < slot.opensAt ? (
                            <span>
                              Hasta el {days[(dayOfWeek + 1) % 7]} {slot.closesAt}
                            </span>
                          ) : null}
                        </div>
                      ),
                  )}
                  {!hours.some((slot) => slot.dayOfWeek === dayOfWeek) && <p>Cerrado</p>}
                  <Button
                    variant="secondary"
                    onClick={() =>
                      setHours([...hours, { dayOfWeek, opensAt: '09:00', closesAt: '17:00' }])
                    }
                  >
                    Agregar franja
                  </Button>
                </fieldset>
              ))}
            </Card>
          </div>
        </form>
      </main>
    </OwnerPanelLayout>
  );
}
