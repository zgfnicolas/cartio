import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { merchants } from './catalog/merchants.ts';
import { people } from './catalog/people.ts';
import { places } from './catalog/places.ts';

// docs/demo-data.md es lo que el equipo lee para entrar a cada cuenta y probar la demo. Se escribe
// a mano a partir del catálogo; este test avisa cuando el catálogo cambia y el documento no.
const doc = readFileSync(new URL('../../../../../docs/demo-data.md', import.meta.url), 'utf8');

describe('docs/demo-data.md', () => {
  it('lista el email y el nombre de cada persona del seed', () => {
    for (const person of people) {
      expect(doc, `${person.name} (${person.email})`).toContain(`\`${person.email}\``);
      expect(doc, person.name).toContain(person.name);
    }
  });

  it('lista cada comercio con su dirección', () => {
    for (const merchant of merchants) {
      expect(doc, merchant.name).toContain(merchant.name);
      expect(doc, `${merchant.name}: ${merchant.address}`).toContain(merchant.address);
    }
  });

  it('lista cada lugar con sus alias y la atribución de OpenStreetMap (ODbL)', () => {
    for (const place of places) {
      expect(doc, place.name).toContain(place.name);
      expect(doc, place.slug).toContain(`\`${place.slug}\``);
      for (const alias of place.aliases) {
        expect(doc, `${place.slug}: ${alias}`).toContain(`\`${alias}\``);
      }
    }
    expect(doc).toContain('OpenStreetMap');
    expect(doc).toContain('ODbL');
  });

  it('no publica ninguna contraseña: solo dice de dónde sale cada una', () => {
    expect(doc).toContain('DEMO_SEED_PASSWORD');
    expect(doc).toContain('ADMIN_SEED_PASSWORD');
    // Ninguna línea asigna una contraseña ("clave: algo", "password = algo").
    expect(doc).not.toMatch(/(contraseña|password|clave)\s*[:=]\s*\S+/i);
  });
});
