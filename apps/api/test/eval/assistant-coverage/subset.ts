// Subconjunto `smoke` del eval de cobertura (#330): unas 40 preguntas, estratificadas por dimensión,
// para correr en cada PR sin gastar la cuota gratuita (el conjunto completo son unos 1,5 millones de
// tokens; el plan gratuito de Groq da unos 200.000 por día).
import type { CoverageQuestion } from './types.ts';

/** Cada dimensión aporta su primera pregunta; las que tienen 12 o más aportan también la cuarta. */
export function smokeQuestions(questions: readonly CoverageQuestion[]): CoverageQuestion[] {
  const seen = new Map<string, number>();
  const sizes = new Map<string, number>();
  for (const question of questions) {
    sizes.set(question.dimension, (sizes.get(question.dimension) ?? 0) + 1);
  }
  return questions.filter((question) => {
    const index = seen.get(question.dimension) ?? 0;
    seen.set(question.dimension, index + 1);
    return index === 0 || (index === 3 && (sizes.get(question.dimension) ?? 0) >= 12);
  });
}
