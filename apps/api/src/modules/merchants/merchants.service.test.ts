import { describe, expect, it, vi } from 'vitest';
import type { MerchantRepository } from './merchants.repository.ts';
import { createMerchantService, MerchantProfileNotFoundError } from './merchants.service.ts';

const now = new Date('2026-12-05T12:00:00Z');
const merchant = {
  id: '29ca86fc-d7ca-4c2c-8d3d-8dc71d263cb0',
  slug: 'cafe-del-barrio',
  name: 'Café del barrio',
  typeSlug: 'cafe',
  description: null,
  address: 'Calle 123',
  location: { x: -58.4, y: -34.6 },
  phone: null,
  whatsapp: null,
  socialLinks: {},
  logoPath: null,
  coverPath: null,
  priceRange: 2,
  services: [],
  paymentMethods: [],
  scoreSum: 0,
  reviewCount: 0,
  openingHours: [{ dayOfWeek: 6, opensAt: '20:00:00', closesAt: '02:00:00' }],
};
const userId = '8b8a59a9-3bee-4aed-9dab-de409c83d2ab';

function setup() {
  const repository = {
    findPublicBySlug: vi.fn<MerchantRepository['findPublicBySlug']>().mockResolvedValue(merchant),
    findOwnedById: vi.fn<MerchantRepository['findOwnedById']>().mockResolvedValue(merchant),
    findMembership: vi.fn<MerchantRepository['findMembership']>().mockResolvedValue(null),
    updateOwnedProfile: vi
      .fn<MerchantRepository['updateOwnedProfile']>()
      .mockResolvedValue(merchant),
    replaceOpeningHours: vi
      .fn<MerchantRepository['replaceOpeningHours']>()
      .mockResolvedValue(merchant),
  };
  return {
    service: createMerchantService(repository, { publicUrl: vi.fn() }, () => now),
    repository,
  };
}

describe('ficha y perfil del comercio', () => {
  it('hu27 consulta el perfil autorizado del dueño', async () => {
    const { service, repository } = setup();
    await expect(service.getOwnedProfile(userId, merchant.id)).resolves.toMatchObject({
      id: merchant.id,
    });
    expect(repository.findOwnedById).toHaveBeenCalledExactlyOnceWith(userId, merchant.id);
    repository.findOwnedById.mockResolvedValueOnce(undefined);
    await expect(service.getOwnedProfile(userId, merchant.id)).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
  });
  it('rn41 expone coordenadas y conserva una franja nocturna en HH:mm', async () => {
    const { service } = setup();
    await expect(service.getPublicProfile(merchant.slug)).resolves.toMatchObject({
      location: { longitude: -58.4, latitude: -34.6 },
      openingHours: [{ dayOfWeek: 6, opensAt: '20:00', closesAt: '02:00' }],
    });
  });

  it('rn24 devuelve el mismo error si la ficha o la escritura ya no están disponibles', async () => {
    const { service, repository } = setup();
    repository.findPublicBySlug.mockResolvedValueOnce(undefined);
    repository.updateOwnedProfile.mockResolvedValueOnce(undefined);
    await expect(service.getPublicProfile(merchant.slug)).rejects.toBeInstanceOf(
      MerchantProfileNotFoundError,
    );
    await expect(
      service.updateProfile(userId, merchant.id, { description: null }),
    ).rejects.toBeInstanceOf(MerchantProfileNotFoundError);
  });

  it('rn41 abierto ahora se calcula con el reloj inyectado en hora de Argentina', async () => {
    const { service, repository } = setup();
    // Sábado 09:00 en Argentina: la nocturna 20:00–02:00 todavía no empezó.
    await expect(service.getPublicProfile(merchant.slug)).resolves.toMatchObject({
      openNow: false,
    });
    // Domingo 01:30 en Argentina (04:30 UTC): abierto por la cola de la nocturna del sábado.
    const dawn = new Date('2026-12-06T04:30:00Z');
    const atDawn = createMerchantService(repository, { publicUrl: vi.fn() }, () => dawn);
    await expect(atDawn.getPublicProfile(merchant.slug)).resolves.toMatchObject({
      openNow: true,
    });
  });

  it('hu27 pasa solo el parche solicitado y actualiza con el reloj inyectado', async () => {
    const { service, repository } = setup();
    const patch = { phone: null, services: [] };
    await service.updateProfile(userId, merchant.id, patch);
    expect(repository.updateOwnedProfile).toHaveBeenCalledExactlyOnceWith(
      userId,
      merchant.id,
      patch,
      now,
    );
  });

  it('rn14 expone "Nuevo" con menos de 3 reseñas y Puntuación desde 3 en la ficha', async () => {
    const { service, repository } = setup();
    repository.findPublicBySlug.mockResolvedValueOnce({
      ...merchant,
      scoreSum: 10,
      reviewCount: 2,
    });
    await expect(service.getPublicProfile(merchant.slug)).resolves.toMatchObject({
      averageScore: null,
      reviewCount: 2,
      isNew: true,
    });

    repository.findPublicBySlug.mockResolvedValueOnce({
      ...merchant,
      scoreSum: 14,
      reviewCount: 3,
    });
    await expect(service.getPublicProfile(merchant.slug)).resolves.toMatchObject({
      averageScore: 4.7,
      reviewCount: 3,
      isNew: false,
    });
  });
});
