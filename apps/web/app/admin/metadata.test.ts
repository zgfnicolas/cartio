import type { Metadata } from 'next';
import { expect, it } from 'vitest';

import { metadata as editReview } from '../perfil/resenas/[reviewId]/editar/layout';
import { metadata as editMerchant } from './comercios/[merchantId]/editar/page';
import { metadata as newMerchant } from './comercios/nuevo/page';
import { metadata as merchants } from './comercios/page';
import { metadata as reports } from './denuncias/page';

it.each<[Metadata, string]>([
  [merchants, 'Comercios (administración) · Cartio'],
  [newMerchant, 'Nuevo comercio · Cartio'],
  [editMerchant, 'Editar comercio · Cartio'],
  [reports, 'Denuncias · Cartio'],
  [editReview, 'Editar reseña · Cartio'],
])('la pantalla tiene título propio y no se indexa: %#', (metadata, title) => {
  expect(metadata.title).toBe(title);
  expect(metadata.robots).toEqual({ index: false });
});
