'use client';

import {
  imageContentTypeSchema,
  openingHoursListSchema,
  updateMerchantProfileRequestSchema,
  type MerchantProfileResponse,
  type OpeningHours,
  type UpdateMerchantProfileRequest,
} from '@cartio/shared';
import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useCurrentUser } from '@/lib/auth/use-current-user';
import { useMerchantMemberships } from '@/lib/cashier/use-merchant-memberships';
import { maxImageBytes } from '@/lib/images/prepare-image';
import { useOwnerProfile } from '@/lib/owner/use-owner-profile';
import { merchantPath, routes } from '@/lib/routes';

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

export function OwnerProfileScreen({ merchantId }: { merchantId?: string }) {
  const user = useCurrentUser();
  const memberships = useMerchantMemberships(
    user.data?.role === 'customer' && user.data.emailVerified,
  );
  if (user.isError) return <p role="alert">No pudimos cargar tu sesión.</p>;
  if (!user.data) return <p role="status">Cargando…</p>;
  if (!user.data.emailVerified || user.data.role !== 'customer')
    return <p>Verificá tu email para acceder al panel.</p>;
  if (memberships.isPending) return <p role="status">Cargando comercios…</p>;
  if (memberships.isError)
    return (
      <div>
        <p role="alert">No pudimos cargar tus comercios.</p>
        <Button onClick={() => void memberships.refetch()}>Reintentar</Button>
      </div>
    );
  const owned = memberships.data.items.filter((item) => item.role === 'owner');
  if (!merchantId)
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
        <h1 className="font-display text-3xl font-bold">Elegí un comercio</h1>
        {owned.length === 0 && <p>No tenés comercios asignados como dueño.</p>}
        {owned.map((item) =>
          item.active ? (
            <Link
              key={item.merchantId}
              href={`/panel/${item.merchantId}`}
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
  return <OwnerProfileLoader key={merchantId} merchantId={merchantId} />;
}

function OwnerProfileLoader({ merchantId }: { merchantId: string }) {
  const owner = useOwnerProfile(merchantId);
  if (owner.profile.isPending) return <p role="status">Cargando perfil…</p>;
  if (owner.profile.isError)
    return (
      <div>
        <p role="alert">No pudimos cargar el perfil.</p>
        <Button onClick={() => void owner.profile.refetch()}>Reintentar</Button>
      </div>
    );
  return <OwnerProfileForm initial={owner.profile.data} owner={owner} />;
}

function OwnerProfileForm({
  initial,
  owner,
}: {
  initial: MerchantProfileResponse;
  owner: ReturnType<typeof useOwnerProfile>;
}) {
  const [description, setDescription] = useState(initial.description ?? '');
  const [address, setAddress] = useState(initial.address);
  const [phone, setPhone] = useState(initial.phone ?? '');
  const instagramKey =
    Object.keys(initial.socialLinks).find((key) => key.toLowerCase() === 'instagram') ??
    'instagram';
  const [instagram, setInstagram] = useState(initial.socialLinks[instagramKey] ?? '');
  const [priceRange, setPriceRange] = useState(initial.priceRange);
  const [selectedServices, setServices] = useState(initial.services);
  const [selectedPayments, setPayments] = useState(initial.paymentMethods);
  const [hours, setHours] = useState<OpeningHours[]>(initial.openingHours);
  const [savedProfile, setSavedProfile] = useState(initial);
  const [savedHours, setSavedHours] = useState(initial.openingHours);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [imageMessage, setImageMessage] = useState('');
  const [imagePreviews, setImagePreviews] = useState<Partial<Record<'logo' | 'cover', string>>>({});
  const busy = owner.update.isPending || owner.hours.isPending || owner.image.isPending;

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
      setError('Revisá los horarios. Las franjas deben ser válidas y no pueden superponerse.');
      return;
    }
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
    } catch {
      setError(
        profileSaved
          ? 'Guardamos el perfil. No pudimos guardar los horarios; reintentá.'
          : 'No pudimos guardar los cambios. Reintentá.',
      );
    }
  }

  async function upload(file: File | undefined, kind: 'logo' | 'cover') {
    if (!file) return;
    setImageMessage('');
    if (file.size <= maxImageBytes && imageContentTypeSchema.safeParse(file.type).success) {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (typeof result === 'string') {
          setImagePreviews((previous) => ({ ...previous, [kind]: result }));
        }
      };
      reader.readAsDataURL(file);
    }
    try {
      await owner.image.mutateAsync({ file, kind });
      setImageMessage('Guardamos la imagen.');
    } catch (uploadError) {
      setImageMessage(
        uploadError instanceof Error ? uploadError.message : 'No pudimos subir la imagen.',
      );
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-5 p-6">
      <Link href="/panel">Cambiar de comercio</Link>
      <h1 className="font-display text-3xl font-bold">Perfil y horarios</h1>
      <p>Lo que ven tus clientes en la ficha del comercio.</p>
      <div className="flex flex-wrap gap-3">
        <Button asChild variant="secondary">
          <Link href={merchantPath(initial.slug)}>Ver ficha</Link>
        </Button>
        <Button loading={busy} onClick={() => void save()}>
          Guardar cambios
        </Button>
        <Link href={routes.cashier}>Abrir Modo caja</Link>
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-xl font-bold">Imágenes</h2>
          <p>JPG, PNG o WebP de hasta 2 MB.</p>
          {(['logo', 'cover'] as const).map((kind) => (
            <label key={kind} className="flex flex-col gap-2">
              {kind === 'logo' ? 'Logo' : 'Portada'}
              {imagePreviews[kind] && (
                <span>
                  Vista previa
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
              {(kind === 'logo' ? owner.profile.data?.logoUrl : owner.profile.data?.coverUrl) && (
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
              )}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  void upload(file, kind);
                }}
              />
            </label>
          ))}
          {imageMessage && <p role="status">{imageMessage}</p>}
          <label>
            Descripción
            <textarea
              className="w-full border-2 border-ink p-2"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </label>
          <label>
            Dirección
            <input
              className="w-full border-2 border-ink p-2"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </label>
          <label>
            Rango de precio
            <select
              className="w-full border-2 border-ink p-2"
              value={priceRange}
              onChange={(e) => setPriceRange(Number(e.target.value))}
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
              className="w-full border-2 border-ink p-2"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <label>
            Instagram
            <input
              className="w-full border-2 border-ink p-2"
              value={instagram}
              onChange={(e) => setInstagram(e.target.value)}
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
                    setServices(
                      e.target.checked
                        ? [...selectedServices, value]
                        : selectedServices.filter((item) => item !== value),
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
                    setPayments(
                      e.target.checked
                        ? [...selectedPayments, value]
                        : selectedPayments.filter((item) => item !== value),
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
                          type="time"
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
                          type="time"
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
                      {slot.opensAt === '00:00' && slot.closesAt === '00:00' ? (
                        <span>Abierto 24 h</span>
                      ) : slot.closesAt < slot.opensAt ? (
                        <span>Hasta el día siguiente</span>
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
    </main>
  );
}
