#!/usr/bin/env node
// Lleva las dependencias ("blocked by") de los tickets del MVP al grafo desacoplado de
// dependency-data.mjs (spec #119, plan docs/plans/119-decouple-ticket-dependencies.md):
// - saca y agrega las relaciones de bloqueo nativas de GitHub;
// - reescribe la sección "## Blocked by" del cuerpo de cada ticket con los bloqueos nuevos;
// - agrega a #33, #34 y #39 la sección con el alcance que suman.
//
// Por defecto es una simulación: muestra lo que cambiaría y no toca nada. Con --apply lo aplica.
// Es idempotente: una segunda corrida no cambia nada.
//
// Uso: node scripts/github/sync-dependencies.mjs [--apply]
// Necesita `gh` autenticado con el scope `repo`.
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { REPO } from './board-data.mjs';
import * as depData from './dependency-data.mjs';
import { graphql, rest } from './gh.mjs';

/**
 * Valida el grafo: todo bloqueo apunta a un ticket del grafo, nadie se bloquea a sí mismo y
 * no hay ciclos. Función pura.
 * @param {Record<number, number[]>} deps
 */
export function checkGraph(deps) {
  for (const [ticket, blockers] of Object.entries(deps)) {
    for (const b of blockers) {
      if (b === Number(ticket)) throw new Error(`#${ticket} se bloquea a sí mismo`);
      if (!(b in deps)) throw new Error(`#${ticket} depende de #${b}, que no está en el grafo`);
    }
  }
  /** @type {Map<number, 'visiting' | 'done'>} */
  const state = new Map();
  const visit = (/** @type {number} */ n, /** @type {number[]} */ path) => {
    if (state.get(n) === 'done') return;
    if (state.get(n) === 'visiting')
      throw new Error(`Ciclo: ${[...path, n].map((x) => `#${x}`).join(' → ')}`);
    state.set(n, 'visiting');
    for (const b of deps[n] ?? []) visit(b, [...path, n]);
    state.set(n, 'done');
  };
  for (const ticket of Object.keys(deps)) visit(Number(ticket), []);
}

/**
 * Largo del camino crítico (en tickets) de un grafo sin ciclos. Función pura.
 * @param {Record<number, number[]>} deps
 */
export function criticalPathLength(deps) {
  /** @type {Map<number, number>} */
  const memo = new Map();
  const level = (/** @type {number} */ n) => {
    const known = memo.get(n);
    if (known !== undefined) return known;
    const value = 1 + Math.max(0, ...(deps[n] ?? []).map(level));
    memo.set(n, value);
    return value;
  };
  return Math.max(...Object.keys(deps).map((n) => level(Number(n))));
}

/** @returns {{ add: number[], remove: number[] }} */
export function diffBlockers(/** @type {number[]} */ current, /** @type {number[]} */ desired) {
  return {
    add: desired.filter((n) => !current.includes(n)).sort((a, b) => a - b),
    remove: current.filter((n) => !desired.includes(n)).sort((a, b) => a - b),
  };
}

/**
 * Contenido de la sección "Blocked by": una línea por bloqueo, con el código del ticket
 * ("1.5") sacado del título, como en el resto de los tickets.
 * @param {number[]} blockers
 * @param {Map<number, string>} titles
 */
export function renderBlocked(blockers, titles) {
  if (blockers.length === 0) return depData.NOT_BLOCKED;
  return [...blockers]
    .sort((a, b) => a - b)
    .map((n) => {
      const code = /^(\d+\.\d+) ·/.exec(titles.get(n) ?? '')?.[1];
      return code ? `- #${n} (${code})` : `- #${n}`;
    })
    .join('\n');
}

/**
 * Reemplaza el contenido de una sección `## …` hasta la sección siguiente. Función pura.
 * @param {string} body
 * @param {string} heading
 * @param {string} content
 */
export function replaceSection(body, heading, content) {
  const start = body.indexOf(`${heading}\n`);
  if (start === -1) throw new Error(`Falta la sección "${heading}"`);
  const contentStart = start + heading.length + 1;
  const next = body.indexOf('\n## ', contentStart);
  const end = next === -1 ? body.length : next + 1;
  return `${body.slice(0, contentStart)}\n${content}\n${next === -1 ? '' : '\n'}${body.slice(end)}`;
}

/**
 * Agrega la sección de alcance antes de "## Rama, plan y PR" (o al final), una sola vez.
 * @param {string} body
 * @param {string[]} items
 */
export function addScope(body, items) {
  if (body.includes(depData.SCOPE_HEADING)) return body;
  const section = `${depData.SCOPE_HEADING}\n\n${items.map((i) => `- ${i}`).join('\n')}\n\n`;
  const anchor = body.indexOf('## Rama, plan y PR');
  return anchor === -1
    ? `${body.trimEnd()}\n\n${section}`
    : `${body.slice(0, anchor)}${section}${body.slice(anchor)}`;
}

// ---------------------------------------------------------------------------------------------

/**
 * @typedef {{ number: number, databaseId: number, title: string, body: string, blockedBy: { nodes: { number: number }[] } }} GqlIssue
 */

const ISSUES_QUERY = `query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) { issues(first: 100, after: $after, states: [OPEN, CLOSED]) {
    pageInfo { hasNextPage endCursor }
    nodes { number databaseId title body blockedBy(first: 30) { nodes { number } } }
  } }
}`;

/** @returns {Map<number, GqlIssue>} */
function loadIssues() {
  /** @type {Map<number, GqlIssue>} */
  const issues = new Map();
  /** @type {string | null} */
  let after = null;
  do {
    const data =
      /** @type {{ repository: { issues: { pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: GqlIssue[] } } }} */ (
        graphql(ISSUES_QUERY, { owner: REPO.owner, name: REPO.name, after })
      );
    for (const issue of data.repository.issues.nodes) issues.set(issue.number, issue);
    const page = data.repository.issues.pageInfo;
    after = page.hasNextPage ? page.endCursor : null;
  } while (after);
  return issues;
}

function main() {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } });
  const apply = values.apply;
  const deps = /** @type {Record<number, number[]>} */ (depData.DEPENDENCIES);
  checkGraph(deps);
  console.log(
    apply
      ? 'APLICANDO cambios en GitHub'
      : 'SIMULACIÓN: no se cambia nada (agregá --apply para aplicar)',
  );

  const repoPath = `repos/${REPO.owner}/${REPO.name}`;
  const issues = loadIssues();
  const titles = new Map([...issues.values()].map((i) => [i.number, i.title]));
  /** @type {Record<number, number[]>} */
  const current = Object.fromEntries(
    Object.keys(deps).map((n) => [
      n,
      issues.get(Number(n))?.blockedBy.nodes.map((b) => b.number) ?? [],
    ]),
  );
  // Lo que hay hoy en GitHub puede tener un ciclo transitorio (una corrida que se cortó a la mitad).
  const currentOnlyInGraph = Object.fromEntries(
    Object.entries(current).map(([n, bs]) => [n, bs.filter((b) => b in deps)]),
  );
  /** @type {string} */
  let today;
  try {
    checkGraph(currentOnlyInGraph);
    today = `${criticalPathLength(currentOnlyInGraph)} tickets`;
  } catch (error) {
    today = `hay un ciclo (${error instanceof Error ? error.message : String(error)})`;
  }
  console.log(`Camino crítico: hoy ${today} → ${criticalPathLength(deps)}`);

  /** @type {{ number: number, add: number[], remove: number[], body: string | null }[]} */
  const changes = [];
  for (const [key, desired] of Object.entries(deps)) {
    const number = Number(key);
    const issue = issues.get(number);
    if (!issue) throw new Error(`#${number} no existe en GitHub`);
    const { add, remove } = diffBlockers(current[number] ?? [], desired);

    let body = replaceSection(
      issue.body.replace(/\r\n/g, '\n'),
      depData.BLOCKED_HEADING,
      renderBlocked(desired, titles),
    );
    const scope = depData.SCOPE_ADDITIONS[number];
    if (scope) body = addScope(body, scope);
    const bodyChanged = body !== issue.body.replace(/\r\n/g, '\n');
    if (add.length === 0 && remove.length === 0 && !bodyChanged) continue;

    changes.push({ number, add, remove, body: bodyChanged ? body : null });
    const parts = [];
    if (remove.length > 0) parts.push(`- ${remove.map((n) => `#${n}`).join(', ')}`);
    if (add.length > 0) parts.push(`+ ${add.map((n) => `#${n}`).join(', ')}`);
    if (bodyChanged)
      parts.push(
        scope && !issue.body.includes(depData.SCOPE_HEADING) ? 'cuerpo y alcance' : 'cuerpo',
      );
    console.log(`  #${number} ${parts.join(' · ')}`);
  }
  const removed = changes.reduce((n, c) => n + c.remove.length, 0);
  const added = changes.reduce((n, c) => n + c.add.length, 0);
  console.log(
    `${changes.length} tickets con cambios: ${removed} bloqueos que se sacan y ${added} que se agregan`,
  );
  if (!apply) return;

  const databaseId = (/** @type {number} */ n) => {
    const id = issues.get(n)?.databaseId;
    if (id === undefined) throw new Error(`#${n} no existe en GitHub`);
    return id;
  };
  // Tres pasadas: GitHub rechaza agregar un bloqueo que cierre un ciclo con uno viejo todavía
  // presente, así que primero se sacan todos los viejos, después se agregan los nuevos.
  for (const c of changes)
    for (const n of c.remove)
      rest('DELETE', `${repoPath}/issues/${c.number}/dependencies/blocked_by/${databaseId(n)}`);
  for (const c of changes)
    for (const n of c.add)
      rest('POST', `${repoPath}/issues/${c.number}/dependencies/blocked_by`, {
        issue_id: databaseId(n),
      });
  for (const c of changes)
    if (c.body !== null) rest('PATCH', `${repoPath}/issues/${c.number}`, { body: c.body });
  console.log('Listo.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
