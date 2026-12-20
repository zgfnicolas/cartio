import { describe, expect, it, vi } from 'vitest';
import { anonymizeAssistantInput, createCachedCatalogNames } from './assistant-redaction.ts';

describe('anonymizeAssistantInput', () => {
  it('rn42 anonimiza la pregunta y las preguntas anteriores de la conversación', () => {
    const { input, findings } = anonymizeAssistantInput(
      {
        question: 'Mandame las opciones a juan@gmail.com',
        history: [{ question: 'Mi cel es 11-5555-1234, algo barato', outcome: 'reply' }],
      },
      [],
    );

    expect(input.question).toBe('Mandame las opciones a [email]');
    expect(input.history?.[0]?.question).toBe('Mi cel es [teléfono], algo barato');
    expect(findings).toEqual({ email: 1, phone: 1 });
  });

  it('rn42 no toca una pregunta sin datos personales ni los campos estructurados', () => {
    const request = {
      question: 'Milanesa napolitana abierta ahora por menos de $15.000',
      location: { latitude: -27.4, longitude: -58.8 },
    };
    const { input, findings } = anonymizeAssistantInput(request, []);

    expect(input).toEqual(request);
    expect(findings).toEqual({});
  });

  it('rn42 los nombres del catálogo no se tachan como si fueran personas', () => {
    const question = 'Cómo llego a Café Martín desde el centro';

    expect(anonymizeAssistantInput({ question }, ['Café Martín']).input.question).toBe(question);
    expect(anonymizeAssistantInput({ question }, []).input.question).not.toBe(question);
  });

  it('rn42 los hallazgos solo cuentan tipos y cantidades, nunca el valor', () => {
    const { findings } = anonymizeAssistantInput({ question: 'Llamame al 11-5555-1234' }, []);

    expect(JSON.stringify(findings)).not.toMatch(/5555/u);
  });
});

describe('createCachedCatalogNames', () => {
  it('lee el catálogo una vez por ventana y vuelve a leer al vencer', async () => {
    let clock = 0;
    const load = vi.fn(() => Promise.resolve(['La Esquina']));
    const names = createCachedCatalogNames(load, { ttlMs: 1_000, now: () => clock });

    await names();
    await names();
    expect(load).toHaveBeenCalledTimes(1);
    clock = 1_001;
    await names();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('si la lectura falla sigue con la lista anterior, o vacía si no hubo ninguna', async () => {
    let clock = 0;
    const load = vi
      .fn<() => Promise<readonly string[]>>()
      .mockRejectedValueOnce(new Error('caída'))
      .mockResolvedValueOnce(['La Esquina'])
      .mockRejectedValueOnce(new Error('caída'));
    const names = createCachedCatalogNames(load, { ttlMs: 10, now: () => clock });

    expect(await names()).toEqual([]);
    clock = 20;
    expect(await names()).toEqual(['La Esquina']);
    clock = 40;
    expect(await names()).toEqual(['La Esquina']);
  });
});
