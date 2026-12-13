// Generador pseudoaleatorio con semilla fija (mulberry32) para el seed de demo (#104). Con la
// misma semilla da siempre la misma secuencia: el seed es determinista. `fork` crea un generador
// independiente por sección, así agregar una consulta al azar en una parte no corre todos los
// datos de las demás.

export interface Rng {
  /** Número en [0, 1). */
  next(): number;
  /** Entero en [min, max], los dos incluidos. */
  int(min: number, max: number): number;
  chance(probability: number): boolean;
  pick<T>(items: readonly T[]): T;
  /** `count` elementos distintos, en orden aleatorio. */
  sample<T>(items: readonly T[], count: number): T[];
  shuffle<T>(items: readonly T[]): T[];
  /** Elige con probabilidad proporcional al peso. */
  weighted<T>(items: readonly T[], weight: (item: T) => number): T;
  /** Aproximación a una normal (suma de uniformes), suficiente para puntajes. */
  normal(mean: number, deviation: number): number;
  fork(label: string): Rng;
}

// FNV-1a de 32 bits: mezcla la semilla con el nombre de la sección.
function hash32(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function createRng(seed: number): Rng {
  let state = seed >>> 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const int = (min: number, max: number): number => {
    if (min > max)
      throw new Error(`int: el mínimo (${min}) no puede ser mayor que el máximo (${max})`);
    return min + Math.floor(next() * (max - min + 1));
  };

  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('pick: la lista está vacía');
    return items[Math.floor(next() * items.length)] as T;
  };

  const shuffle = <T>(items: readonly T[]): T[] => {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const other = Math.floor(next() * (index + 1));
      [copy[index], copy[other]] = [copy[other] as T, copy[index] as T];
    }
    return copy;
  };

  return {
    next,
    int,
    chance: (probability) => next() < probability,
    pick,
    sample: (items, count) => shuffle(items).slice(0, count),
    shuffle,
    weighted: (items, weight) => {
      if (items.length === 0) throw new Error('weighted: la lista está vacía');
      const weights = items.map((item) => Math.max(0, weight(item)));
      const total = weights.reduce((sum, value) => sum + value, 0);
      if (total <= 0) return pick(items);
      let target = next() * total;
      for (let index = 0; index < items.length; index += 1) {
        target -= weights[index] as number;
        if (target < 0) return items[index] as (typeof items)[number];
      }
      return items[items.length - 1] as (typeof items)[number];
    },
    normal: (mean, deviation) => {
      const sum = next() + next() + next() + next() - 2; // media 0, desvío ~0,58
      return mean + (sum / 0.58) * deviation;
    },
    fork: (label) => createRng(hash32(`${seed}:${label}`)),
  };
}
