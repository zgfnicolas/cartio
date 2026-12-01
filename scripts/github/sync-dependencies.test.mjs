// Tests del desacople de dependencias. Correr con: node --test "scripts/**/*.test.mjs"
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { SPECS } from './board-data.mjs';
import * as depData from './dependency-data.mjs';
import {
  addScope,
  checkGraph,
  criticalPathLength,
  diffBlockers,
  renderBlocked,
  replaceSection,
} from './sync-dependencies.mjs';

const deps = /** @type {Record<number, number[]>} */ (depData.DEPENDENCIES);
const mvpTickets = Object.entries(SPECS)
  .filter(([spec]) => Number(spec) < 119)
  .flatMap(([, s]) => s.tickets)
  .filter((n) => n !== 2);

describe('grafo desacoplado', () => {
  it('cubre exactamente los tickets del MVP (specs 1 a 14)', () => {
    assert.deepEqual(
      Object.keys(deps)
        .map(Number)
        .sort((a, b) => a - b),
      [...mvpTickets].sort((a, b) => a - b),
    );
  });

  it('no tiene ciclos, autobloqueos ni bloqueos a tickets de afuera', () => {
    assert.doesNotThrow(() => checkGraph(deps));
  });

  it('el camino crítico baja a 9 tickets', () => {
    assert.equal(criticalPathLength(deps), 9);
  });

  it('ningún ticket de la web depende de un ticket de la API', () => {
    const apiTickets = new Set(
      Object.entries(SPECS)
        .filter(([spec]) => Number(spec) >= 15 && Number(spec) <= 20)
        .flatMap(([, s]) => s.tickets),
    );
    const webTickets = Object.entries(SPECS)
      .filter(([spec]) => Number(spec) >= 21 && Number(spec) <= 24)
      .flatMap(([, s]) => s.tickets);
    for (const t of webTickets)
      for (const b of deps[t] ?? []) assert.ok(!apiTickets.has(b), `#${t} depende de #${b}`);
  });

  it('los tickets que suman alcance existen en el grafo', () => {
    for (const n of Object.keys(depData.SCOPE_ADDITIONS)) assert.ok(n in deps);
  });

  it('detecta un ciclo', () => {
    assert.throws(() => checkGraph({ 1: [2], 2: [3], 3: [1] }), /Ciclo/);
    assert.throws(() => checkGraph({ 1: [9] }), /no está en el grafo/);
  });
});

describe('funciones puras', () => {
  it('diffBlockers separa lo que se agrega de lo que se saca', () => {
    assert.deepEqual(diffBlockers([46, 51], [39, 33]), { add: [33, 39], remove: [46, 51] });
    assert.deepEqual(diffBlockers([33, 39], [39, 33]), { add: [], remove: [] });
  });

  it('renderBlocked usa el código del título y "Ninguno" si no hay bloqueos', () => {
    const titles = new Map([
      [33, '1.6 · Infraestructura de tests'],
      [39, '2.5 · Middlewares de permisos'],
      [2, 'Tests de restricciones'],
    ]);
    assert.equal(renderBlocked([39, 33], titles), '- #33 (1.6)\n- #39 (2.5)');
    assert.equal(renderBlocked([2], titles), '- #2');
    assert.equal(renderBlocked([], titles), depData.NOT_BLOCKED);
  });

  it('replaceSection cambia solo la sección pedida', () => {
    const body =
      '## What to build\n\nAlgo.\n\n## Blocked by\n\n- #46 (3.5)\n- #51 (4.2)\n\n## Rama, plan y PR\n\n- Rama: x\n';
    const out = replaceSection(body, '## Blocked by', '- #33 (1.6)');
    assert.equal(
      out,
      '## What to build\n\nAlgo.\n\n## Blocked by\n\n- #33 (1.6)\n\n## Rama, plan y PR\n\n- Rama: x\n',
    );
    assert.equal(replaceSection(out, '## Blocked by', '- #33 (1.6)'), out);
  });

  it('replaceSection funciona si la sección es la última', () => {
    assert.equal(
      replaceSection('## A\n\nx\n\n## Blocked by\n\n- #1', '## Blocked by', '- #2'),
      '## A\n\nx\n\n## Blocked by\n\n- #2\n',
    );
  });

  it('addScope agrega la sección antes de "Rama, plan y PR" y una sola vez', () => {
    const body = '## Blocked by\n\n- #32 (1.5)\n\n## Rama, plan y PR\n\n- Rama: x\n';
    const once = addScope(body, ['Storage.']);
    assert.ok(once.indexOf(depData.SCOPE_HEADING) < once.indexOf('## Rama, plan y PR'));
    assert.ok(once.includes('- Storage.'));
    assert.equal(addScope(once, ['Storage.']), once);
  });
});
