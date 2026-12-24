// Calibración empírica de los umbrales de conciliación de datos libres (`#328`, `RN-43`).
// Usa el modelo local real `Xenova/multilingual-e5-small` (requiere `apps/api/.cache/huggingface`).
// Mide la similitud coseno de pares etiquetados y comprueba la regla de decisión de conciliación.
import { describe, expect, it } from 'vitest';
import { passageEmbedder } from '../../src/modules/assistant/assistant-embeddings.ts';
import { FACT_RECALL_MIN_SIMILARITY } from '../../src/modules/assistant/assistant-memory-facts.rules.ts';
import {
  hasCompatibleCacheModifiers,
  normalizePlanCacheQuestion,
} from '../../src/modules/assistant/assistant-plan-cache.rules.ts';

type Label = 'duplicate' | 'contradiction' | 'distinct';
type LabeledPair = readonly [a: string, b: string, label: Label];

// Candidatos iniciales; la fase 1 los confirma o los ajusta con esta medición.
// Medido: el coseno solo no separa duplicados de contradicciones ni de temas cercanos (los rangos se
// solapan). Por eso solo se refresca sin ayuda por encima de DUPLICATE_THRESHOLD; entre RELATED_THRESHOLD
// y ese valor decide la marca explícita del plan (`sameAs` o `contradicts`), y por debajo se agrega.
const DUPLICATE_THRESHOLD = Number(process.env.FACT_DUPLICATE_THRESHOLD ?? 0.97);
const RELATED_THRESHOLD = Number(process.env.FACT_RELATED_THRESHOLD ?? 0.9);

const PAIRS: readonly LabeledPair[] = [
  // Mismo dato dicho de otra forma: refresca el uso.
  ['Le gustó el flat white de Tostado', 'Le gusta el flat white de Tostado', 'duplicate'],
  ['Le gustó el flat white de Tostado', 'Tomó un flat white en Tostado y le encantó', 'duplicate'],
  ['Evita lugares ruidosos', 'No le gustan los lugares ruidosos', 'contradiction'],
  ['Prefiere lugares tranquilos', 'Busca sitios tranquilos para charlar', 'duplicate'],
  ['Va seguido a cafeterías con wifi', 'Suele ir a cafés con wifi', 'duplicate'],
  ['Le gusta el helado de dulce de leche', 'Le encanta el helado de dulce de leche', 'duplicate'],
  ['Trabaja desde cafés por la tarde', 'Suele trabajar en cafeterías a la tarde', 'duplicate'],
  ['Le gustan las pizzas finas a la piedra', 'Prefiere la pizza fina a la piedra', 'duplicate'],
  ['Prefiere mesas al aire libre', 'Le gusta sentarse afuera, en mesas al aire libre', 'duplicate'],
  [
    'Va a parrillas con la familia los domingos',
    'Los domingos come en parrilla con su familia',
    'duplicate',
  ],
  ['Le gusta el café de especialidad', 'Prefiere el café de especialidad', 'duplicate'],
  ['Le gustan las milanesas napolitanas', 'Le encantan las milanesas a la napolitana', 'duplicate'],
  // Sentido opuesto con casi las mismas palabras: modifica si la nueva es explícita.
  ['Le gusta el picante', 'No le gusta el picante', 'contradiction'],
  ['Le gusta la comida picante', 'Evita la comida picante', 'contradiction'],
  ['Le gustan los lugares ruidosos', 'Evita lugares ruidosos', 'contradiction'],
  ['Le gusta el flat white de Tostado', 'No le gustó el flat white de Tostado', 'contradiction'],
  ['Va seguido a Tostado', 'Ya no va a Tostado', 'contradiction'],
  ['Le gusta la pizza con anchoas', 'No le gusta la pizza con anchoas', 'contradiction'],
  ['Prefiere mesas al aire libre', 'Prefiere mesas adentro, no al aire libre', 'contradiction'],
  ['Le gusta el café con azúcar', 'Toma el café sin azúcar', 'contradiction'],
  ['Le gusta ir con música fuerte', 'Prefiere lugares sin música fuerte', 'contradiction'],
  ['Le gusta el helado muy dulce', 'Le gusta el helado poco dulce', 'contradiction'],
  ['Le encantó el servicio de Tostado', 'Le pareció malo el servicio de Tostado', 'contradiction'],
  ['Va a lugares con mucha gente', 'Evita lugares con mucha gente', 'contradiction'],
  // Temas distintos, aunque de la misma familia: se agrega.
  [
    'Le gustó el flat white de Tostado',
    'Le gustó el helado de dulce de leche de Rapa Nui',
    'distinct',
  ],
  ['Evita lugares ruidosos', 'Le gusta el café de especialidad', 'distinct'],
  ['Trabaja desde cafés por la tarde', 'Va a parrillas con la familia los domingos', 'distinct'],
  ['Le gusta la comida picante', 'Prefiere mesas al aire libre', 'distinct'],
  ['Le gustan las pizzas finas a la piedra', 'Le gustan las milanesas napolitanas', 'distinct'],
  ['Va seguido a cafeterías con wifi', 'Le gusta el helado de dulce de leche', 'distinct'],
  ['Le gusta el flat white de Tostado', 'Le gusta el flat white de Mate Café', 'distinct'],
  ['Le gusta la pizza con anchoas', 'Le gusta la pizza con muzzarella', 'distinct'],
  ['Prefiere lugares tranquilos', 'Prefiere mesas al aire libre', 'distinct'],
  ['Le gusta el café con leche de avena', 'Le gusta el café con leche de almendras', 'distinct'],
];

type Decision = 'duplicate' | 'related' | 'distinct';

/** Regla de decisión que se implementará en la fase 3, con los umbrales a calibrar. */
function decide(similarity: number, guardCompatible: boolean): Decision {
  if (similarity >= DUPLICATE_THRESHOLD && guardCompatible) return 'duplicate';
  if (similarity >= RELATED_THRESHOLD) return 'related';
  return 'distinct';
}

function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  let dot = 0;
  for (let index = 0; index < a.length; index += 1) dot += (a[index] ?? 0) * (b[index] ?? 0);
  return dot;
}

describe('calibración de datos libres (RN-43)', () => {
  it('rn43 mide la similitud de pares etiquetados y no toma una contradicción como duplicado', async () => {
    await passageEmbedder.preload();

    const rows: Array<{
      pair: string;
      label: Label;
      similarity: number;
      guard: boolean;
      decision: Decision;
    }> = [];
    for (const [a, b, label] of PAIRS) {
      const [ea, eb] = await Promise.all([
        passageEmbedder.embedQuery(a),
        passageEmbedder.embedQuery(b),
      ]);
      const similarity = Number(cosineSimilarity(ea, eb).toFixed(4));
      const guard = hasCompatibleCacheModifiers(
        normalizePlanCacheQuestion(a),
        normalizePlanCacheQuestion(b),
      );
      rows.push({
        pair: `${a} <> ${b}`,
        label,
        similarity,
        guard,
        decision: decide(similarity, guard),
      });
    }

    const byLabel = (label: Label) => rows.filter((row) => row.label === label);
    const range = (label: Label) => {
      const values = byLabel(label).map((row) => row.similarity);
      return { min: Math.min(...values), max: Math.max(...values) };
    };
    console.info('MEM_PAIRS', JSON.stringify(rows));
    console.info(
      'MEM_RANGES',
      JSON.stringify({
        duplicate: range('duplicate'),
        contradiction: range('contradiction'),
        distinct: range('distinct'),
        thresholds: { DUPLICATE_THRESHOLD, RELATED_THRESHOLD },
      }),
    );
    const duplicateRecall =
      byLabel('duplicate').filter((row) => row.decision === 'duplicate').length /
      byLabel('duplicate').length;
    console.info('MEM_DUPLICATE_RECALL', duplicateRecall.toFixed(2));

    // Lo grave: tomar una contradicción o un tema distinto como duplicado perdería o falsearía un dato.
    expect(rows.filter((row) => row.label !== 'duplicate' && row.decision === 'duplicate')).toEqual(
      [],
    );
    // Los temas distintos no deben quedar tan cerca como para exigir la marca del plan.
    expect(range('distinct').min).toBeLessThan(RELATED_THRESHOLD);
  }, 180_000);

  it('rn43 mide la similitud pregunta→dato para fijar el piso de recuperación', async () => {
    await passageEmbedder.preload();
    const relevant: ReadonlyArray<readonly [string, string]> = [
      ['un café para trabajar un rato', 'Evita lugares ruidosos'],
      ['dónde tomo algo tranquilo', 'Evita lugares ruidosos'],
      ['una cafetería para charlar', 'Prefiere lugares tranquilos'],
      ['dónde tomo un flat white', 'Le gustó el flat white de Tostado'],
      ['café de especialidad cerca', 'Le gusta el café de especialidad'],
      ['un lugar para trabajar con la notebook', 'Va seguido a cafeterías con wifi'],
      ['dónde como una pizza', 'Le gustan las pizzas finas a la piedra'],
      ['una milanesa rica', 'Le gustan las milanesas napolitanas'],
      ['un postre dulce', 'Le gusta el helado de dulce de leche'],
      ['un lugar para ir con la familia el domingo', 'Va a parrillas con la familia los domingos'],
      ['dónde me siento afuera', 'Prefiere mesas al aire libre'],
      ['algo con picante', 'Le gusta la comida picante'],
    ];
    const irrelevant: ReadonlyArray<readonly [string, string]> = [
      ['una pizzería abierta ahora', 'Evita lugares ruidosos'],
      ['dónde compro pan', 'Le gustó el flat white de Tostado'],
      ['una heladería cerca', 'Va a parrillas con la familia los domingos'],
      ['hamburguesa con papas', 'Le gusta el café de especialidad'],
      ['un lugar con estacionamiento', 'Le gustan las milanesas napolitanas'],
      ['qué lugares abren hoy', 'Prefiere mesas al aire libre'],
      ['una empanada de carne', 'Le gusta el helado de dulce de leche'],
      ['la mejor puntuada de la zona', 'Va seguido a cafeterías con wifi'],
      ['sushi para dos', 'Le gustan las pizzas finas a la piedra'],
      ['una panadería con facturas', 'Le gusta la comida picante'],
      ['comida vegana', 'Evita lugares ruidosos'],
      ['algo barato para almorzar', 'Prefiere lugares tranquilos'],
    ];
    const measure = async (pairs: ReadonlyArray<readonly [string, string]>) =>
      Promise.all(
        pairs.map(async ([question, fact]) => {
          const [q, f] = await Promise.all([
            passageEmbedder.embedQuery(question),
            passageEmbedder.embedQuery(fact),
          ]);
          return {
            pair: `${question} <> ${fact}`,
            similarity: Number(cosineSimilarity(q, f).toFixed(4)),
          };
        }),
      );
    const relevantRows = await measure(relevant);
    const irrelevantRows = await measure(irrelevant);
    const bounds = (rows: Array<{ similarity: number }>) => ({
      min: Math.min(...rows.map((row) => row.similarity)),
      max: Math.max(...rows.map((row) => row.similarity)),
    });
    console.info('MEM_RECALL_RELEVANT', JSON.stringify(relevantRows));
    console.info('MEM_RECALL_IRRELEVANT', JSON.stringify(irrelevantRows));
    console.info(
      'MEM_RECALL_RANGES',
      JSON.stringify({ relevant: bounds(relevantRows), irrelevant: bounds(irrelevantRows) }),
    );
    // El piso no debe dejar afuera ninguna pregunta relevante de la muestra.
    expect(bounds(relevantRows).min).toBeGreaterThanOrEqual(FACT_RECALL_MIN_SIMILARITY);
  }, 180_000);
});
