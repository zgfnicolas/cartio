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
import { ChartColumn, Gift, Plus, Star, Store, Trash2, Upload } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';

import { Badge } from '@/components/ui/badge';
import { Banner } from '@/components/ui/banner';
import { Button } from '@/components/ui/button';
import { Card, CardTitle } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { Skeleton } from '@/components/ui/skeleton';
import { maxImageBytes } from '@/lib/images/prepare-image';
import { MERCHANT_PRICE_RANGES, formatPriceRangeText } from '@/lib/merchant-labels';
import { formatScore } from '@/lib/merchant-profile/format';
import { accessDenied } from '@/lib/owner/access-denied';
import { useMerchantMetrics } from '@/lib/owner/use-merchant-metrics';
import { useOwnerProfile } from '@/lib/owner/use-owner-profile';
import { merchantPath, ownerPanelPath, routes } from '@/lib/routes';
import { cn } from '@/lib/utils';

const days = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const integerFormat = new Intl.NumberFormat('es-AR');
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

const controlClass =
  'min-h-11 w-full rounded-sm border-2 border-ink bg-paper px-3 py-2.5 font-sans text-base text-ink placeholder:text-ink-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-invalid:border-error disabled:bg-sunken disabled:text-ink-muted';
const labelClass = 'font-sans text-sm font-semibold text-ink';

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

function OwnerProfileSkeleton() {
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title="Perfil y horarios" />
      <div role="status" aria-busy="true" className="flex flex-col gap-5">
        <span className="sr-only">Cargando perfil…</span>
        <Skeleton className="h-5 w-80 max-w-full" />
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="flex flex-col gap-5">
            <Skeleton className="h-64 w-full rounded-md" />
            <Skeleton className="h-96 w-full rounded-md" />
          </div>
          <Skeleton className="h-152 w-full rounded-md" />
        </div>
      </div>
    </div>
  );
}

/** Franja operativa de los últimos 30 días (#419); degrada sin bloquear el formulario si `/metrics` falla. */
function OwnerQuickPulse({ merchant }: { merchant: MerchantProfileResponse }) {
  const metrics = useMerchantMetrics(merchant.id);
  const metricsAccessLost = metrics.isError && accessDenied(metrics.error);
  // RN-41: refleja si hay horarios cargados junto con la portada actual de la ficha.
  const hint =
    merchant.openingHours.length === 0
      ? 'Cargá tus horarios para mostrar disponibilidad.'
      : !merchant.coverUrl
        ? 'Sumá una foto de portada para destacar tu ficha.'
        : 'Horarios y portada cargados.';

  return (
    <section
      aria-label="Pulso rápido de los últimos 30 días"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {metrics.isPending ? (
        <div role="status" aria-busy="true" className="contents">
          <span className="sr-only">Cargando métricas…</span>
          <Skeleton className="h-28 w-full rounded-md" />
          <Skeleton className="h-28 w-full rounded-md" />
          <Skeleton className="h-28 w-full rounded-md" />
        </div>
      ) : metrics.data && !metricsAccessLost ? (
        <>
          <Card className="gap-1.5 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <ChartColumn aria-hidden="true" className="size-4 text-ink" />
              <span className="font-mono text-xs font-semibold uppercase">Visitas · 30 días</span>
            </div>
            <p className="font-display text-2xl font-extrabold text-ink">
              {integerFormat.format(metrics.data.visits.total)}
            </p>
            <Link
              href={ownerPanelPath(merchant.id, 'metricas')}
              className="inline-flex min-h-11 items-center self-start font-sans text-xs font-semibold text-blue underline underline-offset-4"
            >
              Ver métricas
            </Link>
          </Card>

          <Card className="gap-1.5 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <Gift aria-hidden="true" className="size-4 text-ink" />
              <span className="font-mono text-xs font-semibold uppercase">Canjes · 30 días</span>
            </div>
            <p className="font-display text-2xl font-extrabold text-ink">
              {integerFormat.format(metrics.data.redemptions.deliveredCount)}
            </p>
            <Link
              href={ownerPanelPath(merchant.id, 'programa')}
              className="inline-flex min-h-11 items-center self-start font-sans text-xs font-semibold text-blue underline underline-offset-4"
            >
              Ver programa
            </Link>
          </Card>

          <Card className="gap-1.5 p-4 shadow-sm">
            <div className="flex items-center gap-2 text-ink-muted">
              <Star aria-hidden="true" className="size-4 fill-mustard text-ink" />
              <span className="font-mono text-xs font-semibold uppercase">Puntuación</span>
            </div>
            {/* RN-14: la Puntuación acumulada se muestra desde 3 reseñas; antes figura como "Nuevo". */}
            {!metrics.data.reviews.isNew && metrics.data.reviews.cumulativeAverageScore !== null ? (
              <p className="font-display text-2xl font-extrabold text-ink">
                {formatScore(metrics.data.reviews.cumulativeAverageScore)}{' '}
                <span className="font-sans text-xs font-normal text-ink-muted">
                  ({metrics.data.reviews.cumulativeReviewCount} reseñas)
                </span>
              </p>
            ) : (
              <Badge variant="tag" className="self-start">
                Nuevo
              </Badge>
            )}
            <Link
              href={ownerPanelPath(merchant.id, 'resenas')}
              className="inline-flex min-h-11 items-center self-start font-sans text-xs font-semibold text-blue underline underline-offset-4"
            >
              Ver reseñas
            </Link>
          </Card>
        </>
      ) : (
        <Card className="gap-2 p-4 shadow-sm sm:col-span-2 xl:col-span-3">
          <div className="flex items-center gap-2 text-ink-muted">
            <ChartColumn aria-hidden="true" className="size-4 text-ink" />
            <span className="font-mono text-xs font-semibold uppercase">Pulso operativo</span>
          </div>
          {metricsAccessLost ? (
            <>
              <p className="font-sans text-sm text-ink-muted">
                Ya no tenés acceso a este comercio.
              </p>
              <Link
                href={routes.ownerPanel}
                className="inline-flex min-h-11 items-center self-start font-sans text-xs font-semibold text-blue underline underline-offset-4"
              >
                Ver mis comercios
              </Link>
            </>
          ) : (
            <>
              <p className="font-sans text-sm text-ink-muted">
                No pudimos cargar las métricas de los últimos 30 días. Podés seguir editando tu
                ficha.
              </p>
              <Button
                type="button"
                variant="secondary"
                loading={metrics.isFetching}
                onClick={() => void metrics.refetch()}
                className="self-start"
              >
                Reintentar
              </Button>
            </>
          )}
        </Card>
      )}

      <Card className="gap-1.5 p-4 shadow-sm">
        <div className="flex items-center gap-2 text-ink-muted">
          <Store aria-hidden="true" className="size-4 text-ink" />
          <span className="font-mono text-xs font-semibold uppercase">Estado de la ficha</span>
        </div>
        {/* RN-41: estado abierto/cerrado según los horarios vigentes del comercio. */}
        <Badge variant={merchant.openNow ? 'open' : 'closed'} className="self-start">
          {merchant.openNow ? 'Abierto ahora' : 'Cerrado'}
        </Badge>
        <p className="font-sans text-xs text-ink-muted">{hint}</p>
      </Card>
    </section>
  );
}

/** "Perfil y horarios". El acceso y el panel lateral los pone `OwnerPanelShell`. */
export function OwnerProfileScreen({ merchantId }: { merchantId: string }) {
  return <OwnerProfileLoader key={merchantId} merchantId={merchantId} />;
}

function OwnerProfileLoader({ merchantId }: { merchantId: string }) {
  const owner = useOwnerProfile(merchantId);
  if (owner.profile.isPending) return <OwnerProfileSkeleton />;
  if (owner.profile.isError && (!owner.profile.data || accessDenied(owner.profile.error)))
    return (
      <div className="flex flex-col items-start gap-3">
        <PageHeader title="Perfil y horarios" />
        <Banner tone="error" title="No pudimos cargar el perfil." />
        <Button variant="secondary" onClick={() => void owner.profile.refetch()}>
          Reintentar
        </Button>
      </div>
    );
  if (!owner.profile.data) return <OwnerProfileSkeleton />;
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
  const fileInputRefs = useRef<Partial<Record<'logo' | 'cover', HTMLInputElement | null>>>({});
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
        setSavedProfile(result);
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
      <div className="flex flex-col items-start gap-3">
        <PageHeader title="Perfil y horarios" />
        <Banner tone="error" title="Ya no tenés acceso a este comercio." />
        <Button asChild variant="secondary">
          <Link href={routes.ownerPanel}>Ver mis comercios</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        title="Perfil y horarios"
        description="Lo que ven tus clientes en la ficha del comercio."
        actions={
          <>
            <Button asChild variant="secondary">
              <Link href={merchantPath(initial.slug)}>Ver ficha</Link>
            </Button>
            <Button type="submit" form="owner-profile-form" loading={busy}>
              Guardar cambios
            </Button>
          </>
        }
      />
      <OwnerQuickPulse merchant={owner.profile.data ?? savedProfile} />
      {message && <Banner tone="success" title={message} />}
      {error && <Banner tone="error" title={error} />}
      <form id="owner-profile-form" onSubmit={(event) => void handleSubmit(save)(event)}>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
          <div className="flex min-w-0 flex-col gap-5">
            <Card className="min-w-0 gap-4">
              <div className="flex flex-col gap-1">
                <CardTitle as="h2">Imágenes</CardTitle>
                <p className="font-sans text-sm text-ink-muted">JPG, PNG o WebP de hasta 2 MB.</p>
              </div>
              {(['logo', 'cover'] as const).map((kind) => {
                const publishedUrl =
                  kind === 'logo' ? owner.profile.data?.logoUrl : owner.profile.data?.coverUrl;
                const previewUrl = imagePreviews[kind];
                const isLogo = kind === 'logo';
                return (
                  <div
                    key={kind}
                    className="flex flex-col gap-3 rounded-md border-2 border-line-muted bg-sunken p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor={`owner-image-${kind}`} className={labelClass}>
                        {isLogo ? 'Logo' : 'Portada'}
                      </label>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => fileInputRefs.current[kind]?.click()}
                      >
                        <Upload aria-hidden="true" className="size-4 shrink-0" />
                        <span>{publishedUrl ? 'Cambiar imagen' : 'Subir imagen'}</span>
                      </Button>
                      <input
                        ref={(element) => {
                          fileInputRefs.current[kind] = element;
                        }}
                        id={`owner-image-${kind}`}
                        type="file"
                        tabIndex={-1}
                        className="sr-only"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={busy}
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          event.target.value = '';
                          void upload(file, kind);
                        }}
                      />
                    </div>
                    <div className="flex flex-wrap items-start gap-4">
                      {previewUrl && (
                        <div className="flex flex-col gap-1.5">
                          <span className="font-sans text-xs font-semibold text-ink-muted">
                            Vista previa sin confirmar
                          </span>
                          <div
                            className={cn(
                              'overflow-hidden border-2 border-ink bg-paper',
                              isLogo ? 'size-20 rounded-full' : 'aspect-video w-44 rounded-md',
                            )}
                          >
                            <Image
                              src={previewUrl}
                              alt=""
                              width={isLogo ? 80 : 176}
                              height={isLogo ? 80 : 99}
                              unoptimized
                              className="size-full object-cover"
                            />
                          </div>
                        </div>
                      )}
                      {publishedUrl ? (
                        <div className="flex flex-col gap-1.5">
                          <span className="font-sans text-xs font-semibold text-ink-muted">
                            Imagen publicada
                          </span>
                          <div
                            className={cn(
                              'overflow-hidden border-2 border-ink bg-paper',
                              isLogo ? 'size-20 rounded-full' : 'aspect-video w-44 rounded-md',
                            )}
                          >
                            <Image
                              src={publishedUrl}
                              alt=""
                              width={isLogo ? 80 : 176}
                              height={isLogo ? 80 : 99}
                              className="size-full object-cover"
                            />
                          </div>
                        </div>
                      ) : !previewUrl ? (
                        <div
                          className={cn(
                            'flex items-center justify-center border-2 border-dashed border-line-muted bg-paper px-3 text-center font-sans text-xs font-medium text-ink-muted',
                            isLogo ? 'size-20 rounded-full' : 'aspect-video w-44 rounded-md',
                          )}
                        >
                          {isLogo ? 'Sin logo' : 'Sin portada publicada'}
                        </div>
                      ) : null}
                    </div>
                    {imageMessages[kind] && (
                      <p
                        role={imageMessages[kind]?.error ? 'alert' : 'status'}
                        className={cn(
                          'font-sans text-sm font-semibold',
                          imageMessages[kind]?.error ? 'text-error' : 'text-success',
                        )}
                      >
                        {imageMessages[kind]?.text}
                      </p>
                    )}
                  </div>
                );
              })}
            </Card>

            <Card className="min-w-0 gap-4">
              <CardTitle as="h2">Datos del comercio</CardTitle>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-description" className={labelClass}>
                  Descripción
                </label>
                <textarea
                  id="owner-description"
                  rows={3}
                  {...register('description')}
                  className={cn(controlClass, 'resize-y')}
                  value={description}
                  onChange={(e) => setValue('description', e.target.value, { shouldDirty: true })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-address" className={labelClass}>
                  Dirección
                </label>
                <input
                  id="owner-address"
                  {...register('address')}
                  className={controlClass}
                  value={address}
                  onChange={(e) => setValue('address', e.target.value, { shouldDirty: true })}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="owner-price-range" className={labelClass}>
                  Rango de precio
                </label>
                <select
                  id="owner-price-range"
                  {...register('priceRange')}
                  className={controlClass}
                  value={priceRange}
                  onChange={(e) =>
                    setValue('priceRange', Number(e.target.value), { shouldDirty: true })
                  }
                >
                  {MERCHANT_PRICE_RANGES.map((n) => (
                    <option key={n} value={n}>
                      {formatPriceRangeText(n)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="owner-phone" className={labelClass}>
                    Teléfono
                  </label>
                  <input
                    id="owner-phone"
                    {...register('phone')}
                    className={controlClass}
                    value={phone}
                    onChange={(e) => setValue('phone', e.target.value, { shouldDirty: true })}
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="owner-instagram" className={labelClass}>
                    Instagram
                  </label>
                  <input
                    id="owner-instagram"
                    {...register('instagram')}
                    className={controlClass}
                    value={instagram}
                    onChange={(e) => setValue('instagram', e.target.value, { shouldDirty: true })}
                  />
                </div>
              </div>
              <fieldset className="flex min-w-0 flex-col gap-2">
                <legend className={labelClass}>Servicios</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {services.map(([value, label]) => {
                    const checked = selectedServices.includes(value);
                    return (
                      <label
                        key={value}
                        className={cn(
                          'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm border-2 px-3 py-2 font-sans text-sm font-semibold text-ink transition-colors',
                          checked
                            ? 'border-ink bg-blue-soft shadow-sm'
                            : 'border-line-muted bg-paper hover:border-ink hover:bg-sunken',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-blue"
                          checked={checked}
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
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <fieldset className="flex min-w-0 flex-col gap-2">
                <legend className={labelClass}>Medios de pago</legend>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {payments.map(([value, label]) => {
                    const checked = selectedPayments.includes(value);
                    return (
                      <label
                        key={value}
                        className={cn(
                          'flex min-h-11 cursor-pointer items-center gap-2.5 rounded-sm border-2 px-3 py-2 font-sans text-sm font-semibold text-ink transition-colors',
                          checked
                            ? 'border-ink bg-blue-soft shadow-sm'
                            : 'border-line-muted bg-paper hover:border-ink hover:bg-sunken',
                        )}
                      >
                        <input
                          type="checkbox"
                          className="size-4 shrink-0 accent-blue"
                          checked={checked}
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
                        <span>{label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </Card>
          </div>

          <Card className="min-w-0 gap-4">
            <div className="flex flex-col gap-1">
              <CardTitle as="h2">Horarios</CardTitle>
              <p className="font-sans text-sm text-ink-muted">
                Una franja puede pasar la medianoche. Para abrir 24 horas, cargá 00:00 a 00:00.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              {days.map((day, dayOfWeek) => {
                const hasSlots = hours.some((slot) => slot.dayOfWeek === dayOfWeek);
                return (
                  <fieldset
                    key={day}
                    className="flex min-w-0 flex-col gap-2.5 rounded-md border-2 border-line-muted bg-sunken p-3.5"
                  >
                    <legend className="px-1 font-display text-base font-bold text-ink">
                      {day}
                    </legend>
                    {!hasSlots && <Badge className="self-start">Cerrado</Badge>}
                    {hours.map(
                      (slot, index) =>
                        slot.dayOfWeek === dayOfWeek && (
                          <div
                            key={index}
                            className="flex flex-col gap-2 rounded-sm border-2 border-line-muted bg-paper p-2.5"
                          >
                            <div className="flex flex-wrap items-end gap-2">
                              <label className="flex min-w-28 flex-1 flex-col gap-1 font-sans text-xs font-semibold text-ink-muted">
                                Apertura
                                <input
                                  {...register(`openingHours.${index}.opensAt`)}
                                  type="time"
                                  aria-invalid={
                                    (showHoursErrors && overlaps[index]! >= 0) || undefined
                                  }
                                  aria-describedby={
                                    showHoursErrors && overlaps[index]! >= 0
                                      ? `hours-overlap-${index}`
                                      : undefined
                                  }
                                  className={cn(
                                    'min-h-11 w-full rounded-sm border-2 bg-paper px-3 font-mono text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
                                    showHoursErrors && overlaps[index]! >= 0
                                      ? 'border-error'
                                      : 'border-ink',
                                  )}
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
                              <label className="flex min-w-28 flex-1 flex-col gap-1 font-sans text-xs font-semibold text-ink-muted">
                                Cierre
                                <input
                                  {...register(`openingHours.${index}.closesAt`)}
                                  type="time"
                                  aria-invalid={
                                    (showHoursErrors && overlaps[index]! >= 0) || undefined
                                  }
                                  aria-describedby={
                                    showHoursErrors && overlaps[index]! >= 0
                                      ? `hours-overlap-${index}`
                                      : undefined
                                  }
                                  className={cn(
                                    'min-h-11 w-full rounded-sm border-2 bg-paper px-3 font-mono text-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue',
                                    showHoursErrors && overlaps[index]! >= 0
                                      ? 'border-error'
                                      : 'border-ink',
                                  )}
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
                                <Trash2 aria-hidden="true" className="size-4 shrink-0" />
                                <span>Quitar franja</span>
                              </Button>
                            </div>
                            {showHoursErrors && overlaps[index]! >= 0 && (
                              <p
                                id={`hours-overlap-${index}`}
                                role="alert"
                                className="font-sans text-xs font-semibold text-error"
                              >
                                Esta franja se superpone con {hours[overlaps[index]!]!.opensAt} a{' '}
                                {hours[overlaps[index]!]!.closesAt} del{' '}
                                {days[hours[overlaps[index]!]!.dayOfWeek]}.
                              </p>
                            )}
                            {slot.opensAt === '00:00' && slot.closesAt === '00:00' ? (
                              <Badge className="self-start bg-blue-soft">Abierto 24 h</Badge>
                            ) : slot.closesAt < slot.opensAt ? (
                              <Badge className="self-start">
                                Hasta el {days[(dayOfWeek + 1) % 7]} {slot.closesAt}
                              </Badge>
                            ) : null}
                          </div>
                        ),
                    )}
                    <Button
                      variant="secondary"
                      className="self-start"
                      onClick={() =>
                        setHours([...hours, { dayOfWeek, opensAt: '09:00', closesAt: '17:00' }])
                      }
                    >
                      <Plus aria-hidden="true" className="size-4 shrink-0" />
                      <span>Agregar franja</span>
                    </Button>
                  </fieldset>
                );
              })}
            </div>
          </Card>
        </div>
      </form>
    </div>
  );
}
