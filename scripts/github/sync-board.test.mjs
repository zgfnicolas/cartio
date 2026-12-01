// Tests del estado deseado del tablero. Correr con: node --test "scripts/**/*.test.mjs"
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import * as boardData from './board-data.mjs';
import { buildDesiredState, diffIssue } from './sync-board.mjs';

const desired = buildDesiredState();
const knownLabels = new Set(boardData.LABELS.map((l) => l.name));
const openNumbers = [
  ...Object.keys(boardData.SPECS).map(Number),
  ...Object.values(boardData.SPECS).flatMap((s) => s.tickets),
];

describe('estado deseado del tablero', () => {
  it('cubre los 15 specs y sus tickets, más los issues cerrados', () => {
    assert.equal(Object.keys(boardData.SPECS).length, 15);
    for (const n of [...openNumbers, ...Object.keys(boardData.CLOSED_ISSUES).map(Number)])
      assert.ok(desired.has(n), `falta #${n}`);
    assert.equal(desired.size, openNumbers.length + Object.keys(boardData.CLOSED_ISSUES).length);
  });

  it('todo issue abierto tiene nivel, un tipo, al menos un área, ready-for-agent, milestone, semana y prioridad válidas', () => {
    const iterations = new Set(boardData.ITERATION_FIELD.iterations.map((i) => i.title));
    const priorities = new Set(boardData.PRIORITY_OPTIONS.map((o) => o.name));
    const statuses = new Set(boardData.STATUS_OPTIONS.map((o) => o.name));
    for (const n of openNumbers) {
      const issue = desired.get(n);
      assert.ok(issue);
      assert.equal(
        issue.labels.filter((l) => l === 'spec' || l === 'ticket').length,
        1,
        `#${n} nivel`,
      );
      assert.equal(issue.labels.filter((l) => l.startsWith('tipo:')).length, 1, `#${n} tipo`);
      assert.ok(
        issue.labels.some((l) => l.startsWith('area:')),
        `#${n} área`,
      );
      assert.ok(issue.labels.includes('ready-for-agent'), `#${n} triage`);
      assert.equal(issue.milestone, boardData.MVP_MILESTONE);
      // El script busca la iteración por el título `Semana N` y las opciones por nombre.
      assert.ok(iterations.has(`Semana ${issue.week}`), `#${n} semana`);
      assert.ok(priorities.has(issue.priority ?? ''), `#${n} prioridad`);
      assert.ok(statuses.has(issue.status), `#${n} status`);
    }
  });

  it('un ticket sin excepción hereda el área y la semana de su spec', () => {
    assert.deepEqual(desired.get(35)?.labels, [
      'ticket',
      'tipo:feat',
      'area:api',
      'ready-for-agent',
    ]);
    assert.deepEqual([desired.get(42)?.week, desired.get(42)?.priority], [2, 'P1']);
    assert.deepEqual(
      desired.get(25)?.labels.filter((l) => l.startsWith('area:')),
      ['area:api', 'area:web'],
    );
  });

  it('solo usa etiquetas que existen en LABELS', () => {
    for (const [n, issue] of desired)
      for (const l of issue.labels) assert.ok(knownLabels.has(l), `#${n} usa ${l}`);
  });

  it('lo recortable del roadmap queda en P2 con la etiqueta recortable, y nada más', () => {
    const cuttable = [...desired]
      .filter(([, i]) => i.labels.includes('recortable'))
      .map(([n]) => n)
      .sort((a, b) => a - b);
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
    assert.deepEqual(desired.get(29)?.labels, [
      'ticket',
      'tipo:chore',
      'area:shared',
      'ready-for-agent',
    ]);
    assert.deepEqual(desired.get(97)?.labels, [
      'ticket',
      'tipo:feat',
      'area:web',
      'ready-for-agent',
    ]);
  });

  it('los issues cerrados van a Hecho, solo con tipo y área, sin milestone, semana ni prioridad', () => {
    for (const n of Object.keys(boardData.CLOSED_ISSUES).map(Number)) {
      assert.deepEqual(
        [
          desired.get(n)?.status,
          desired.get(n)?.milestone,
          desired.get(n)?.week,
          desired.get(n)?.priority,
        ],
        ['Hecho', null, null, null],
      );
      assert.ok(
        desired.get(n)?.labels.every((l) => l.startsWith('tipo:') || l.startsWith('area:')),
        `#${n}`,
      );
    }
  });

  it('toda excepción de ticket apunta a un ticket de algún spec', () => {
    for (const n of Object.keys(boardData.TICKET_OVERRIDES).map(Number)) {
      assert.ok(
        Object.values(boardData.SPECS).some((s) => s.tickets.includes(n)),
        `#${n} no es ticket de ningún spec`,
      );
    }
  });

  it('falla si un issue aparece dos veces en los datos', () => {
    const data = {
      ...boardData,
      CLOSED_ISSUES: { ...boardData.CLOSED_ISSUES, 28: { kind: 'chore', areas: ['infra'] } },
    };
    assert.throws(() => buildDesiredState(/** @type {any} */ (data)), /#28 aparece dos veces/);
  });
});

describe('datos de configuración', () => {
  it('el milestone del MVP existe y los nombres de etiquetas y milestones son únicos', () => {
    assert.ok(boardData.MILESTONES.some((m) => m.title === boardData.MVP_MILESTONE));
    assert.equal(new Set(boardData.LABELS.map((l) => l.name)).size, boardData.LABELS.length);
    assert.equal(
      new Set(boardData.MILESTONES.map((m) => m.title)).size,
      boardData.MILESTONES.length,
    );
  });

  it('los colores de las etiquetas son hex de 6 dígitos en mayúsculas (si no, el script vería un cambio en cada corrida)', () => {
    for (const l of boardData.LABELS) assert.match(l.color, /^[0-9A-F]{6}$/, l.name);
  });

  it('las vistas usan campos que el proyecto tiene', () => {
    const known = new Set([
      'Title',
      'Labels',
      'Status',
      'Milestone',
      'Parent issue',
      'Linked pull requests',
      'Sub-issues progress',
    ]);
    for (const name of [
      boardData.PRIORITY_FIELD.name,
      boardData.SIZE_FIELD.name,
      boardData.ITERATION_FIELD.name,
    ])
      known.add(name);
    for (const v of boardData.VIEWS)
      for (const f of [...(v.fields ?? []), ...(v.columnBy ? [v.columnBy] : [])])
        assert.ok(known.has(f), `${v.name}: ${f}`);
  });
});

describe('diffIssue: solo completa lo vacío', () => {
  const want = {
    labels: ['ticket', 'tipo:feat', 'area:api'],
    milestone: 'v0.2.0 · MVP',
    status: 'Backlog',
    week: 2,
    priority: 'P1',
  };

  it('un issue nuevo recibe todo: etiquetas, milestone, proyecto y campos', () => {
    const diff = diffIssue(want, { labels: [], milestone: null }, null);
    assert.deepEqual(diff.missingLabels, want.labels);
    assert.equal(diff.setMilestone, 'v0.2.0 · MVP');
    assert.equal(diff.addToProject, true);
    assert.deepEqual(
      diff.fields.map((f) => f.field),
      ['Status', 'Prioridad', 'Semana'],
    );
  });

  it('no pisa Status, Prioridad ni Semana que ya tienen valor', () => {
    const values = new Map([
      ['Status', 'En curso'],
      ['Prioridad', 'P0'],
      ['Semana', 'Semana 1'],
    ]);
    const diff = diffIssue(want, { labels: want.labels, milestone: 'v0.2.0 · MVP' }, values);
    assert.deepEqual(diff.fields, []);
    assert.equal(diff.addToProject, false);
  });

  it('no cambia un milestone distinto: lo reporta', () => {
    const diff = diffIssue(want, { labels: want.labels, milestone: 'v1.0' }, new Map());
    assert.equal(diff.setMilestone, null);
    assert.equal(diff.keptMilestone, 'v1.0');
  });

  it('solo agrega las etiquetas que faltan y nunca saca las que sobran', () => {
    const diff = diffIssue(want, { labels: ['ticket', 'needs-info'], milestone: null }, new Map());
    assert.deepEqual(diff.missingLabels, ['tipo:feat', 'area:api']);
  });

  it('un issue cerrado no recibe milestone, Prioridad ni Semana', () => {
    const closed = {
      labels: ['tipo:docs'],
      milestone: null,
      status: 'Hecho',
      week: null,
      priority: null,
    };
    const diff = diffIssue(closed, { labels: [], milestone: null }, null);
    assert.equal(diff.setMilestone, null);
    assert.deepEqual(diff.fields, [{ field: 'Status', value: 'Hecho' }]);
  });
});
