// Tests del estado deseado del tablero. Correr con: node --test "scripts/**/*.test.mjs"
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as boardData from './board-data.mjs';
import { buildDesiredState } from './sync-board.mjs';

const desired = buildDesiredState();
const knownLabels = new Set(boardData.LABELS.map((l) => l.name));
const openNumbers = [
  ...Object.keys(boardData.SPECS).map(Number),
  ...Object.values(boardData.SPECS).flatMap((s) => s.tickets),
];

describe('estado deseado del tablero', () => {
  it('cubre los 15 specs y sus tickets, más los issues cerrados', () => {
    assert.equal(Object.keys(boardData.SPECS).length, 15);
    for (const n of [...openNumbers, ...Object.keys(boardData.CLOSED_ISSUES).map(Number)]) assert.ok(desired.has(n), `falta #${n}`);
    assert.equal(desired.size, openNumbers.length + Object.keys(boardData.CLOSED_ISSUES).length);
  });

  it('todo issue abierto tiene nivel, un tipo, al menos un área, milestone del MVP, semana y prioridad', () => {
    for (const n of openNumbers) {
      const issue = desired.get(n);
      assert.ok(issue);
      assert.equal(issue.labels.filter((l) => l === 'spec' || l === 'ticket').length, 1, `#${n} nivel`);
      assert.equal(issue.labels.filter((l) => l.startsWith('tipo:')).length, 1, `#${n} tipo`);
      assert.ok(issue.labels.some((l) => l.startsWith('area:')), `#${n} área`);
      assert.equal(issue.milestone, boardData.MVP_MILESTONE);
      assert.ok([1, 2, 3].includes(issue.week ?? 0), `#${n} semana`);
      assert.ok(['P0', 'P1', 'P2'].includes(issue.priority ?? ''), `#${n} prioridad`);
      assert.equal(issue.status, 'Backlog');
    }
  });

  it('solo usa etiquetas que existen en LABELS', () => {
    for (const [n, issue] of desired) for (const l of issue.labels) assert.ok(knownLabels.has(l), `#${n} usa ${l}`);
  });

  it('lo recortable del roadmap queda en P2 con la etiqueta recortable, y nada más', () => {
    const cuttable = [...desired].filter(([, i]) => i.labels.includes('recortable')).map(([n]) => n).sort((a, b) => a - b);
    assert.deepEqual(cuttable, [41, 62, 64, 67, 68, 78]);
    for (const n of cuttable) assert.equal(desired.get(n)?.priority, 'P2');
  });

  it('un ticket de la semana 1 es P0 por defecto, y una excepción lo cambia', () => {
    assert.equal(desired.get(28)?.priority, 'P0');
    assert.deepEqual([desired.get(40)?.week, desired.get(40)?.priority], [2, 'P1']);
    assert.deepEqual([desired.get(41)?.week, desired.get(41)?.priority], [3, 'P2']);
  });

  it('un ticket es feat por defecto, aunque su spec sea chore', () => {
    for (const n of [30, 32, 34]) assert.ok(desired.get(n)?.labels.includes('tipo:feat'), `#${n}`);
    assert.ok(desired.get(14)?.labels.includes('tipo:chore'));
  });

  it('las excepciones de tipo y área pisan los valores del spec', () => {
    assert.deepEqual(desired.get(29)?.labels, ['ticket', 'tipo:chore', 'area:shared', 'ready-for-agent']);
    assert.deepEqual(desired.get(97)?.labels, ['ticket', 'tipo:feat', 'area:web', 'ready-for-agent']);
  });

  it('los issues cerrados van a Hecho, sin milestone, semana ni prioridad', () => {
    for (const n of Object.keys(boardData.CLOSED_ISSUES).map(Number)) {
      assert.deepEqual(
        [desired.get(n)?.status, desired.get(n)?.milestone, desired.get(n)?.week, desired.get(n)?.priority],
        ['Hecho', null, null, null],
      );
    }
  });

  it('falla si un issue aparece dos veces en los datos', () => {
    const data = { ...boardData, CLOSED_ISSUES: { ...boardData.CLOSED_ISSUES, 28: { kind: 'chore', areas: ['infra'] } } };
    assert.throws(() => buildDesiredState(/** @type {any} */ (data)), /#28 aparece dos veces/);
  });
});
