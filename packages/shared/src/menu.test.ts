import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  createMenuCategoryRequestSchema,
  createMenuItemRequestSchema,
  managedMenuItemResponseSchema,
  menuResponseSchema,
  reorderMenuItemsRequestSchema,
} from './menu.ts';

test('menú acepta categorías y productos con etiquetas y precio en centavos', () => {
  assert.equal(createMenuCategoryRequestSchema.safeParse({ name: '  Cafés  ' }).success, true);
  assert.equal(
    createMenuItemRequestSchema.safeParse({
      categoryId: '631fba7e-e378-4df4-afab-915e5d55db79',
      name: 'Café con leche',
      description: null,
      priceCents: 2500,
      tags: ['vegetarian'],
    }).success,
    true,
  );
});

test('menú rechaza etiquetas ajenas, precios inválidos y campos no permitidos', () => {
  const product = {
    categoryId: '631fba7e-e378-4df4-afab-915e5d55db79',
    name: 'Café',
    priceCents: 2500,
  };
  assert.equal(
    createMenuItemRequestSchema.safeParse({ ...product, tags: ['popular'] }).success,
    false,
  );
  assert.equal(
    createMenuItemRequestSchema.safeParse({ ...product, priceCents: -1 }).success,
    false,
  );
  assert.equal(
    createMenuItemRequestSchema.safeParse({ ...product, archivedAt: null }).success,
    false,
  );
});

test('el contrato público conserva agotados y agrupa productos por categoría', () => {
  const parsed = menuResponseSchema.parse({
    merchantId: '631fba7e-e378-4df4-afab-915e5d55db79',
    slug: 'cafe-del-barrio',
    categories: [
      {
        id: '7b6cfa85-75d0-4874-9a4e-ed7fe0665cdd',
        name: 'Cafés',
        sortOrder: 0,
        items: [
          {
            id: 'd79e4a8f-5de8-40e8-9e58-13e474bc2b59',
            categoryId: '7b6cfa85-75d0-4874-9a4e-ed7fe0665cdd',
            name: 'Café',
            description: null,
            priceCents: 2500,
            photoUrl: null,
            tags: [],
            available: false,
            sortOrder: 0,
            averageScore: null,
            reviewCount: 2,
            isNew: true,
          },
        ],
      },
    ],
  });
  assert.equal(parsed.categories[0]?.items[0]?.available, false);
});

test('rn14 los productos del menú público y de gestión exigen coherencia entre Puntuación y Nuevo', () => {
  const baseItem = {
    id: 'd79e4a8f-5de8-40e8-9e58-13e474bc2b59',
    categoryId: '7b6cfa85-75d0-4874-9a4e-ed7fe0665cdd',
    name: 'Café',
    description: null,
    priceCents: 2500,
    photoUrl: null,
    tags: [],
    available: true,
    sortOrder: 0,
  };
  assert.equal(
    menuResponseSchema.safeParse({
      merchantId: '631fba7e-e378-4df4-afab-915e5d55db79',
      slug: 'cafe-del-barrio',
      categories: [
        {
          id: '7b6cfa85-75d0-4874-9a4e-ed7fe0665cdd',
          name: 'Cafés',
          sortOrder: 0,
          items: [{ ...baseItem, averageScore: 4.5, reviewCount: 1, isNew: true }],
        },
      ],
    }).success,
    false,
  );
  assert.equal(
    managedMenuItemResponseSchema.safeParse({
      ...baseItem,
      averageScore: 4.5,
      reviewCount: 3,
      isNew: false,
      archivedAt: null,
    }).success,
    true,
  );
  assert.equal(
    managedMenuItemResponseSchema.safeParse({
      ...baseItem,
      averageScore: null,
      reviewCount: 3,
      isNew: false,
      archivedAt: null,
    }).success,
    false,
  );
});

test('el reordenamiento requiere ids únicos', () => {
  assert.equal(
    reorderMenuItemsRequestSchema.safeParse({
      itemIds: ['d79e4a8f-5de8-40e8-9e58-13e474bc2b59', 'd79e4a8f-5de8-40e8-9e58-13e474bc2b59'],
    }).success,
    false,
  );
});
