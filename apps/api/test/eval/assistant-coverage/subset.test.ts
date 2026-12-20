import { describe, expect, it } from 'vitest';
import { coverageQuestions } from './questions/index.ts';
import { smokeQuestions } from './subset.ts';

describe('subconjunto smoke', () => {
  const smoke = smokeQuestions(coverageQuestions);

  it('tiene entre 30 y 60 preguntas, para no gastar la cuota gratuita', () => {
    expect(smoke.length).toBeGreaterThanOrEqual(30);
    expect(smoke.length).toBeLessThanOrEqual(60);
  });

  it('toma preguntas de todas las dimensiones', () => {
    const all = new Set(coverageQuestions.map((question) => question.dimension));
    expect(new Set(smoke.map((question) => question.dimension))).toEqual(all);
  });

  it('incluye recomendaciones, abstenciones y repreguntas', () => {
    const kinds = new Set(smoke.map((question) => question.expect));
    expect(kinds).toContain('recommend');
    expect(kinds).toContain('abstain');
    expect(kinds).toContain('clarify');
  });

  it('es determinístico y no repite preguntas', () => {
    expect(smokeQuestions(coverageQuestions).map((question) => question.id)).toEqual(
      smoke.map((question) => question.id),
    );
    expect(new Set(smoke.map((question) => question.id)).size).toBe(smoke.length);
  });
});
