import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { fromOriginal, normalizeForDetection, rewrite, toOriginalSpan } from './mapped-text.ts';

describe('mapped-text', () => {
  it('fromOriginal quita los invisibles y mapea cada unidad a su posición en el original', () => {
    const original = 'a​b';
    const mapped = fromOriginal(original);

    assert.equal(mapped.text, 'ab');
    assert.deepEqual(toOriginalSpan(mapped, 0, 2), [0, 3]);
  });

  it('un carácter astral (emoji) antes del dato no desplaza los índices', () => {
    const original = '😋 11-5555-1234';
    const mapped = fromOriginal(original);
    const start = mapped.text.indexOf('11-5555-1234');
    const [from, to] = toOriginalSpan(mapped, start, start + '11-5555-1234'.length);

    assert.equal(original.slice(from, to), '11-5555-1234');
  });

  it('NFKC pasa los dígitos de ancho completo a normales y conserva el tramo original', () => {
    const original = '１１－５５';
    const mapped = fromOriginal(original);

    assert.equal(mapped.text, '11-55');
    assert.deepEqual(toOriginalSpan(mapped, 0, 5), [0, original.length]);
  });

  it('rewrite reemplaza una coincidencia y el reemplazo apunta al tramo completo del original', () => {
    const original = 'juan arroba gmail';
    const rewritten = rewrite(fromOriginal(original), /\sarroba\s/gu, () => '@');

    assert.equal(rewritten.text, 'juan@gmail');
    const at = rewritten.text.indexOf('@');
    assert.deepEqual(toOriginalSpan(rewritten, at, at + 1), [4, 12]);
  });

  it('normalizeForDetection deshace "arroba", "punto" y las letras dentro de un número', () => {
    assert.equal(normalizeForDetection('juan arroba gmail punto com').text, 'juan@gmail.com');
    assert.equal(normalizeForDetection('11-5O55-1234').text, '11-5055-1234');
  });
});
