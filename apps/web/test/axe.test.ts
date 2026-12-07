import { afterEach, describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from './axe';

function mount(html: string): Element {
  document.body.innerHTML = `<main>${html}</main>`;
  return document.body.firstElementChild!;
}

describe('expectNoAxeViolations', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('pasa cuando no hay violaciones', async () => {
    await expect(
      expectNoAxeViolations(mount('<button type="button">Guardar</button>')),
    ).resolves.toBeUndefined();
  });

  it('falla con la regla y el nodo cuando un botón no tiene nombre accesible', async () => {
    await expect(
      expectNoAxeViolations(mount('<button type="button" id="close"></button>')),
    ).rejects.toThrow(/button-name en #close/);
  });
});
