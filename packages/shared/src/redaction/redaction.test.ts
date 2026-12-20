import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  REDACTION_LABELS,
  REDACTION_VERSION,
  containsPersonalData,
  isValidCuit,
  passesLuhn,
  publicAuthorName,
  redact,
  type RedactionKind,
} from './index.ts';
import { negativeCases, positiveCases } from './redaction.cases.test.ts';

const STRUCTURED: readonly RedactionKind[] = ['email', 'phone', 'document', 'card', 'link', 'user'];

describe('conjunto etiquetado', () => {
  it('tiene 200 frases o más, con positivas y negativas', () => {
    assert.ok(positiveCases.length + negativeCases.length >= 200);
    assert.ok(positiveCases.length >= 100);
    assert.ok(negativeCases.length >= 80);
  });

  it('rn42 datos estructurados: recall de 0,98 o más', () => {
    const missed: string[] = [];
    let total = 0;
    for (const item of positiveCases) {
      const output = redact(item.text, { exceptions: item.exceptions ?? [] }).text;
      for (const pii of item.pii ?? []) {
        if (!STRUCTURED.includes(pii.kind)) continue;
        total += 1;
        if (output.includes(pii.value)) missed.push(`${pii.kind}: "${item.text}" -> "${output}"`);
      }
    }
    const recall = (total - missed.length) / total;
    console.log(`Recall de datos estructurados: ${(recall * 100).toFixed(1)} % (${total} datos)`);
    assert.ok(recall >= 0.98, `recall ${recall}\n${missed.join('\n')}`);
  });

  it('rn42 direcciones: se informa el recall', () => {
    const missed: string[] = [];
    let total = 0;
    for (const item of positiveCases) {
      for (const pii of item.pii ?? []) {
        if (pii.kind !== 'address') continue;
        total += 1;
        if (redact(item.text).text.includes(pii.value)) missed.push(item.text);
      }
    }
    console.log(
      `Recall de direcciones: ${(((total - missed.length) / total) * 100).toFixed(1)} % (${total})`,
    );
    assert.ok((total - missed.length) / total >= 0.85, missed.join('\n'));
  });

  it('rn42 nombres: se informa recall y precisión (mejor esfuerzo)', () => {
    const missed: string[] = [];
    let total = 0;
    let falseNames = 0;
    for (const item of positiveCases) {
      for (const pii of item.pii ?? []) {
        if (pii.kind !== 'name') continue;
        total += 1;
        if (redact(item.text).text.includes(pii.value))
          missed.push(`${pii.value} en "${item.text}"`);
      }
    }
    for (const item of negativeCases) {
      falseNames += redact(item.text, { exceptions: item.exceptions ?? [] }).findings.name ?? 0;
    }
    const found = total - missed.length;
    const recall = found / total;
    const precision = found / (found + falseNames);
    console.log(
      `Nombres: recall ${(recall * 100).toFixed(1)} % (${total}), precisión ${(precision * 100).toFixed(1)} % (${falseNames} falsos en frases limpias)`,
    );
    assert.ok(recall >= 0.85, missed.join('\n'));
    assert.ok(precision >= 0.9);
  });

  it('rn42 las frases sin datos personales salen idénticas: falsos positivos de 2 % o menos', () => {
    const changed = negativeCases.flatMap((item) => {
      const result = redact(item.text, { exceptions: item.exceptions ?? [] });
      return result.redacted ? [`"${item.text}" -> "${result.text}"`] : [];
    });
    const rate = changed.length / negativeCases.length;
    console.log(
      `Falsos positivos: ${(rate * 100).toFixed(1)} % (${changed.length} de ${negativeCases.length})`,
    );
    assert.ok(rate <= 0.02, changed.join('\n'));
  });

  it('no tacha de más: lo que no es personal sigue en la frase', () => {
    for (const item of positiveCases) {
      const output = redact(item.text, { exceptions: item.exceptions ?? [] }).text;
      for (const piece of item.keep ?? []) assert.ok(output.includes(piece), `"${item.text}"`);
    }
  });
});

describe('redact', () => {
  it('reemplaza cada dato por su etiqueta y conserva el resto del texto', () => {
    const result = redact('Escribime a juan@gmail.com o llamá al 11-5555-1234 que te contesto');
    assert.equal(
      result.text,
      `Escribime a ${REDACTION_LABELS.email} o llamá al ${REDACTION_LABELS.phone} que te contesto`,
    );
    assert.deepEqual(result.findings, { email: 1, phone: 1 });
    assert.equal(result.redacted, true);
  });

  it('devuelve el mismo texto, sin hallazgos, cuando no hay nada', () => {
    const result = redact('Buena comida y buen precio');
    assert.deepEqual(result, { text: 'Buena comida y buen precio', findings: {}, redacted: false });
  });

  it('una ofuscación se tacha entera en el texto original', () => {
    assert.equal(
      redact('mi mail es juan arroba gmail punto com, escribime').text,
      `mi mail es ${REDACTION_LABELS.email}, escribime`,
    );
    assert.equal(redact('el cel: 11-5O55-1234 ok').text, `el cel: ${REDACTION_LABELS.phone} ok`);
  });

  it('los caracteres invisibles y de ancho completo no esconden un dato', () => {
    assert.equal(redact('ju​an@gmail.com').redacted, true);
    assert.equal(redact('llamá al １１－５５５５－１２３４').redacted, true);
  });

  it('conserva tildes y mayúsculas del resto del texto', () => {
    assert.equal(
      redact('Excelente ATENCIÓN, mi cel es 11 5555 1234. ¡Volveré!').text,
      `Excelente ATENCIÓN, mi cel es ${REDACTION_LABELS.phone}. ¡Volveré!`,
    );
  });

  it('las excepciones del catálogo no se tachan, y sin ellas sí', () => {
    const text = 'Fuimos a Café Martín y me atendió Marcelo';
    assert.equal(redact(text, { exceptions: ['Café Martín'] }).text.includes('Café Martín'), true);
    assert.equal(redact(text, { exceptions: ['Café Martín'] }).text.includes('Marcelo'), false);
  });

  it('es idempotente: anonimizar lo ya anonimizado no cambia nada', () => {
    for (const item of positiveCases) {
      const once = redact(item.text, { exceptions: item.exceptions ?? [] }).text;
      const twice = redact(once, { exceptions: item.exceptions ?? [] });
      assert.equal(twice.text, once, `"${item.text}"`);
      assert.equal(twice.redacted, false);
    }
  });

  it('la salida anonimizada ya no contiene datos personales', () => {
    for (const item of positiveCases) {
      const once = redact(item.text, { exceptions: item.exceptions ?? [] }).text;
      assert.equal(containsPersonalData(once, { exceptions: item.exceptions ?? [] }), false);
    }
  });

  it('nunca guarda el valor encontrado en los hallazgos', () => {
    const result = redact('Mi mail es juan@gmail.com y mi cel 11-5555-1234');
    assert.doesNotMatch(JSON.stringify(result.findings), /juan|5555/u);
  });

  it('rn42 solo cuenta los números de tarjeta que pasan Luhn y los CUIT con dígito verificador', () => {
    assert.equal(passesLuhn('4111111111111111'), true);
    assert.equal(passesLuhn('4111111111111112'), false);
    assert.equal(
      redact('el código 4111 1111 1111 1112 no es una tarjeta').findings.card,
      undefined,
    );
    assert.equal(isValidCuit('20351234564'), true);
    assert.equal(isValidCuit('20351234560'), false);
    assert.equal(redact('el número 20-35123456-0 no es un CUIT').findings.document, undefined);
  });

  it('rn42 un precio, una hora y una cantidad no son un teléfono ni un documento', () => {
    for (const text of ['$15.000', 'a las 21:30', '1500 g', '1.500.000 pesos', 'de 9 a 18']) {
      assert.equal(redact(text).redacted, false, text);
    }
  });

  it('R11: entradas largas y repetitivas se procesan rápido', () => {
    const inputs = [
      'a'.repeat(2_000),
      '1 '.repeat(1_000),
      '1-'.repeat(1_000),
      '@'.repeat(2_000),
      'Juan '.repeat(400),
      `${'a.'.repeat(1_000)}com`,
      `vivo en ${'San '.repeat(500)}`,
      `${'(1'.repeat(1_000)}`,
      ' '.repeat(2_000) + '1',
    ];
    for (const input of inputs) {
      const startedAt = performance.now();
      redact(input);
      const elapsed = performance.now() - startedAt;
      assert.ok(elapsed < 500, `${input.slice(0, 12)}…: ${elapsed.toFixed(0)} ms`);
    }
  });

  it('expone la versión de las reglas', () => {
    assert.equal(Number.isInteger(REDACTION_VERSION) && REDACTION_VERSION >= 1, true);
  });
});

describe('publicAuthorName', () => {
  it('muestra el nombre de pila y la inicial del apellido', () => {
    assert.equal(publicAuthorName('Facundo Zgf'), 'Facundo Z.');
    assert.equal(publicAuthorName('maría josé pérez'), 'María P.');
  });

  it('con una sola palabra muestra solo esa, y sin nombre muestra "Cliente"', () => {
    assert.equal(publicAuthorName('Lucía'), 'Lucía');
    assert.equal(publicAuthorName('   '), 'Cliente');
    assert.equal(publicAuthorName(null), 'Cliente');
    assert.equal(publicAuthorName(undefined), 'Cliente');
  });
});
