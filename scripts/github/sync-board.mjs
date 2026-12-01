#!/usr/bin/env node
// Lleva el tablero de GitHub de Cartio al estado de board-data.mjs: etiquetas, milestones,
// campos del proyecto y relleno de los issues (spec #119, plan docs/plans/120-project-board-labels-milestones.md).
//
// Por defecto es una simulación: muestra lo que cambiaría y no toca nada. Con --apply lo aplica.
// Es idempotente y solo completa lo vacío: no pisa un Status, una Semana, una Prioridad ni un
// milestone que alguien ya cambió a mano, y nunca saca etiquetas de un issue.
//
// Uso: node scripts/github/sync-board.mjs [--step labels|milestones|project|items|views] [--apply]
// Necesita `gh` autenticado con los scopes `repo` y `project`.
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import * as boardData from './board-data.mjs';

/**
 * @typedef {{ labels: string[], milestone: string | null, status: string, week: number | null, priority: string | null }} DesiredIssue
 */

/**
 * Arma el estado deseado de cada issue a partir de los datos del tablero. Función pura.
 * @param {typeof boardData} data
 * @returns {Map<number, DesiredIssue>}
 */
export function buildDesiredState(data = boardData) {
  /** @type {Map<number, DesiredIssue>} */
  const desired = new Map();
  const put = (/** @type {number} */ number, /** @type {DesiredIssue} */ value) => {
    if (desired.has(number)) throw new Error(`El issue #${number} aparece dos veces en los datos del tablero`);
    desired.set(number, value);
  };
  const areaLabels = (/** @type {string[]} */ areas) => areas.map((a) => `area:${a}`);

  for (const [specNumber, spec] of Object.entries(data.SPECS)) {
    put(Number(specNumber), {
      labels: ['spec', `tipo:${spec.kind}`, ...areaLabels(spec.areas), 'ready-for-agent'],
      milestone: data.MVP_MILESTONE,
      status: 'Backlog',
      week: spec.week,
      priority: spec.priority,
    });
    for (const ticket of spec.tickets) {
      const override = data.TICKET_OVERRIDES[ticket] ?? {};
      const week = override.week ?? spec.week;
      put(ticket, {
        labels: [
          'ticket',
          `tipo:${override.kind ?? 'feat'}`,
          ...areaLabels(override.areas ?? spec.areas),
          'ready-for-agent',
          ...(override.cuttable ? ['recortable'] : []),
        ],
        milestone: data.MVP_MILESTONE,
        status: 'Backlog',
        week,
        priority: override.priority ?? (week === 1 ? 'P0' : 'P1'),
      });
    }
  }
  for (const [number, closed] of Object.entries(data.CLOSED_ISSUES)) {
    put(Number(number), {
      labels: [`tipo:${closed.kind}`, ...areaLabels(closed.areas)],
      milestone: null,
      status: 'Hecho',
      week: null,
      priority: null,
    });
  }
  return desired;
}

// ---------------------------------------------------------------------------------------------
// Acceso a GitHub por `gh`

const gh = (/** @type {string[]} */ args, /** @type {string | undefined} */ input) =>
  execFileSync('gh', args, { input, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });

/** @returns {any} */
const rest = (/** @type {string} */ method, /** @type {string} */ path, /** @type {object} */ body) => {
  const out = gh(['api', '-X', method, path, '--input', '-'], JSON.stringify(body ?? {}));
  return out.trim() ? JSON.parse(out) : null;
};

/** @returns {any[]} */
const restAll = (/** @type {string} */ path) => JSON.parse(gh(['api', path, '--paginate', '--slurp'])).flat();

/** @returns {any} */
const graphql = (/** @type {string} */ query, /** @type {Record<string, unknown>} */ variables = {}) => {
  const response = JSON.parse(gh(['api', 'graphql', '--input', '-'], JSON.stringify({ query, variables })));
  if (response.errors) throw new Error(JSON.stringify(response.errors));
  return response.data;
};

const repoPath = `repos/${boardData.REPO.owner}/${boardData.REPO.name}`;
const enc = encodeURIComponent;

// ---------------------------------------------------------------------------------------------
// Pasos

function syncLabels(/** @type {boolean} */ apply) {
  console.log('\n== Etiquetas');
  const existing = new Map(restAll(`${repoPath}/labels?per_page=100`).map((l) => [l.name, l]));
  for (const label of boardData.LABELS) {
    const current = existing.get(label.name);
    if (!current) {
      console.log(`  + ${label.name}`);
      if (apply) rest('POST', `${repoPath}/labels`, label);
    } else if (current.color.toUpperCase() !== label.color || (current.description ?? '') !== label.description) {
      console.log(`  ~ ${label.name} (color o descripción)`);
      if (apply) rest('PATCH', `${repoPath}/labels/${enc(label.name)}`, { color: label.color, description: label.description });
    }
  }
  for (const [from, to] of Object.entries(boardData.LABEL_MIGRATIONS)) {
    if (!existing.has(from)) continue;
    const items = restAll(`${repoPath}/issues?state=all&per_page=100&labels=${enc(from)}`);
    console.log(`  → ${from} pasa a ${to} en ${items.map((i) => `#${i.number}`).join(', ') || 'ningún issue'}, y se borra`);
    if (apply) {
      for (const item of items) rest('POST', `${repoPath}/issues/${item.number}/labels`, { labels: [to] });
      rest('DELETE', `${repoPath}/labels/${enc(from)}`);
    }
  }
  for (const name of boardData.LABELS_TO_DELETE) {
    if (!existing.has(name)) continue;
    const items = restAll(`${repoPath}/issues?state=all&per_page=100&labels=${enc(name)}`);
    if (items.length > 0) {
      console.log(`  ! ${name} no se borra: la usan ${items.map((i) => `#${i.number}`).join(', ')}`);
      continue;
    }
    console.log(`  - ${name}`);
    if (apply) rest('DELETE', `${repoPath}/labels/${enc(name)}`);
  }
}

function syncMilestones(/** @type {boolean} */ apply) {
  console.log('\n== Milestones');
  const existing = new Map(restAll(`${repoPath}/milestones?state=all&per_page=100`).map((m) => [m.title, m]));
  for (const milestone of boardData.MILESTONES) {
    const body = { title: milestone.title, description: milestone.description, ...(milestone.dueOn ? { due_on: milestone.dueOn } : {}) };
    const current = existing.get(milestone.title);
    if (!current) {
      console.log(`  + ${milestone.title}${milestone.dueOn ? ` (vence ${milestone.dueOn.slice(0, 10)})` : ''}`);
      if (apply) rest('POST', `${repoPath}/milestones`, body);
    } else if ((current.description ?? '') !== milestone.description || (current.due_on ?? null)?.slice(0, 10) !== milestone.dueOn?.slice(0, 10)) {
      console.log(`  ~ ${milestone.title} (descripción o vencimiento)`);
      if (apply) rest('PATCH', `${repoPath}/milestones/${current.number}`, body);
    }
  }
}

const PROJECT_QUERY = `query($owner: String!, $number: Int!, $repoOwner: String!, $repoName: String!) {
  repository(owner: $repoOwner, name: $repoName) { id }
  user(login: $owner) { projectV2(number: $number) {
    id title
    repositories(first: 20) { nodes { nameWithOwner } }
    fields(first: 50) { nodes {
      ... on ProjectV2FieldCommon { id name dataType }
      ... on ProjectV2SingleSelectField { options { id name } }
      ... on ProjectV2IterationField { configuration { iterations { id title startDate } } }
    } }
  } }
}`;

function loadProject() {
  const data = graphql(PROJECT_QUERY, {
    owner: boardData.PROJECT.owner,
    number: boardData.PROJECT.number,
    repoOwner: boardData.REPO.owner,
    repoName: boardData.REPO.name,
  });
  const project = data.user.projectV2;
  /** @type {Map<string, any>} */
  const fields = new Map(project.fields.nodes.filter((f) => f.name).map((f) => [f.name, f]));
  return { project, repositoryId: data.repository.id, fields };
}

const optionNames = (/** @type {any} */ field) => (field?.options ?? []).map((/** @type {any} */ o) => o.name).join(',');
const names = (/** @type {{ name: string }[]} */ options) => options.map((o) => o.name).join(',');

function syncProject(/** @type {boolean} */ apply) {
  console.log(`\n== Proyecto #${boardData.PROJECT.number}`);
  const { project, repositoryId, fields } = loadProject();
  const run = (/** @type {string} */ message, /** @type {string} */ mutation, /** @type {Record<string, unknown>} */ input) => {
    console.log(`  ${message}`);
    if (apply) graphql(`mutation($input: ${mutation}Input!) { ${mutation[0]?.toLowerCase()}${mutation.slice(1)}(input: $input) { clientMutationId } }`, { input });
  };

  if (project.title !== boardData.PROJECT.title) {
    run(`~ título: "${project.title}" → "${boardData.PROJECT.title}"`, 'UpdateProjectV2', { projectId: project.id, title: boardData.PROJECT.title });
  }
  const repoName = `${boardData.REPO.owner}/${boardData.REPO.name}`;
  if (!project.repositories.nodes.some((/** @type {any} */ r) => r.nameWithOwner === repoName)) {
    run(`+ vínculo con ${repoName}`, 'LinkProjectV2ToRepository', { projectId: project.id, repositoryId });
  }

  const status = fields.get('Status');
  if (optionNames(status) !== names(boardData.STATUS_OPTIONS)) {
    run(`~ Status: ${optionNames(status)} → ${names(boardData.STATUS_OPTIONS)}`, 'UpdateProjectV2Field', {
      fieldId: status.id,
      singleSelectOptions: boardData.STATUS_OPTIONS,
    });
  }

  const priority = fields.get(boardData.PRIORITY_FIELD.name) ?? fields.get(boardData.PRIORITY_FIELD.from);
  if (priority && (priority.name !== boardData.PRIORITY_FIELD.name || optionNames(priority) !== names(boardData.PRIORITY_OPTIONS))) {
    run(`~ ${priority.name} → ${boardData.PRIORITY_FIELD.name} (${names(boardData.PRIORITY_OPTIONS)})`, 'UpdateProjectV2Field', {
      fieldId: priority.id,
      name: boardData.PRIORITY_FIELD.name,
      singleSelectOptions: boardData.PRIORITY_OPTIONS,
    });
  }

  const size = fields.get(boardData.SIZE_FIELD.from);
  if (size && !fields.has(boardData.SIZE_FIELD.name)) {
    run(`~ ${size.name} → ${boardData.SIZE_FIELD.name}`, 'UpdateProjectV2Field', { fieldId: size.id, name: boardData.SIZE_FIELD.name });
  }

  if (!fields.has(boardData.ITERATION_FIELD.name)) {
    const { name, startDate, duration, iterations } = boardData.ITERATION_FIELD;
    run(`+ campo ${name}: ${iterations.map((i) => `${i.title} (${i.startDate})`).join(', ')}`, 'CreateProjectV2Field', {
      projectId: project.id,
      dataType: 'ITERATION',
      name,
      iterationConfiguration: { startDate, duration, iterations },
    });
  }
}

const ITEMS_QUERY = `query($owner: String!, $number: Int!, $after: String) {
  user(login: $owner) { projectV2(number: $number) { items(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      content { ... on Issue { number repository { nameWithOwner } } }
      fieldValues(first: 20) { nodes {
        ... on ProjectV2ItemFieldSingleSelectValue { name field { ... on ProjectV2FieldCommon { name } } }
        ... on ProjectV2ItemFieldIterationValue { title field { ... on ProjectV2FieldCommon { name } } }
      } }
    }
  } } }
}`;

/** @returns {Map<number, { id: string, values: Map<string, string> }>} */
function loadProjectItems() {
  const repoName = `${boardData.REPO.owner}/${boardData.REPO.name}`;
  /** @type {Map<number, { id: string, values: Map<string, string> }>} */
  const items = new Map();
  /** @type {string | null} */
  let after = null;
  do {
    const page = graphql(ITEMS_QUERY, { owner: boardData.PROJECT.owner, number: boardData.PROJECT.number, after }).user.projectV2.items;
    for (const node of page.nodes) {
      if (node.content?.repository?.nameWithOwner !== repoName) continue;
      const values = new Map();
      for (const v of node.fieldValues.nodes) if (v.field?.name) values.set(v.field.name, v.name ?? v.title);
      items.set(node.content.number, { id: node.id, values });
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return items;
}

function syncItems(/** @type {boolean} */ apply) {
  console.log('\n== Relleno de los issues');
  const desired = buildDesiredState();
  const issues = new Map(restAll(`${repoPath}/issues?state=all&per_page=100`).filter((i) => !i.pull_request).map((i) => [i.number, i]));
  const milestones = new Map(restAll(`${repoPath}/milestones?state=all&per_page=100`).map((m) => [m.title, m.number]));
  const { project, fields } = loadProject();
  const items = loadProjectItems();

  const uncovered = [...issues.values()].filter((i) => i.state === 'open' && !desired.has(i.number)).map((i) => `#${i.number}`);
  if (uncovered.length > 0) console.log(`  ! issues abiertos que no están en board-data.mjs (no se tocan): ${uncovered.join(', ')}`);

  const weekField = fields.get(boardData.ITERATION_FIELD.name);
  const priorityField = fields.get(boardData.PRIORITY_FIELD.name);
  const statusField = fields.get('Status');
  const optionId = (/** @type {any} */ field, /** @type {string} */ name) => field?.options?.find((/** @type {any} */ o) => o.name === name)?.id;
  const iterationId = (/** @type {number} */ week) =>
    weekField?.configuration?.iterations?.find((/** @type {any} */ i) => i.title === `Semana ${week}`)?.id;
  if (apply && (!weekField || !priorityField || optionId(statusField, 'Backlog') === undefined)) {
    throw new Error('Faltan campos u opciones del proyecto: corré antes --step project --apply');
  }

  let changed = 0;
  for (const [number, want] of desired) {
    const issue = issues.get(number);
    if (!issue) {
      console.log(`  ! #${number} no existe en GitHub`);
      continue;
    }
    const changes = [];
    const currentLabels = issue.labels.map((/** @type {any} */ l) => l.name);
    const missingLabels = want.labels.filter((l) => !currentLabels.includes(l));
    /** @type {Record<string, unknown>} */
    const patch = {};
    if (missingLabels.length > 0) {
      changes.push(`+ ${missingLabels.join(', ')}`);
      patch.labels = [...currentLabels, ...missingLabels];
    }
    if (want.milestone && !issue.milestone) {
      changes.push(`milestone ${want.milestone}`);
      patch.milestone = milestones.get(want.milestone) ?? want.milestone;
    } else if (want.milestone && issue.milestone.title !== want.milestone) {
      console.log(`  ! #${number} ya tiene el milestone "${issue.milestone.title}": no se cambia`);
    }

    const item = items.get(number);
    /** @type {[string, any, Record<string, string>][]} */
    const fieldUpdates = [];
    const current = item?.values ?? new Map();
    if (!current.get('Status')) {
      fieldUpdates.push([`Status=${want.status}`, statusField, { singleSelectOptionId: optionId(statusField, want.status) }]);
    }
    if (want.priority && !current.get(boardData.PRIORITY_FIELD.name)) {
      fieldUpdates.push([`Prioridad=${want.priority}`, priorityField, { singleSelectOptionId: optionId(priorityField, want.priority) }]);
    }
    if (want.week && !current.get(boardData.ITERATION_FIELD.name)) {
      fieldUpdates.push([`Semana ${want.week}`, weekField, { iterationId: iterationId(want.week) }]);
    }
    if (!item) changes.push('al proyecto');
    if (fieldUpdates.length > 0) changes.push(fieldUpdates.map(([label]) => label).join(', '));
    if (changes.length === 0) continue;

    changed++;
    console.log(`  #${number} ${issue.state === 'closed' ? '(cerrado) ' : ''}${changes.join(' · ')}`);
    if (!apply) continue;

    if (Object.keys(patch).length > 0) rest('PATCH', `${repoPath}/issues/${number}`, patch);
    const itemId =
      item?.id ??
      graphql('mutation($input: AddProjectV2ItemByIdInput!) { addProjectV2ItemById(input: $input) { item { id } } }', {
        input: { projectId: project.id, contentId: issue.node_id },
      }).addProjectV2ItemById.item.id;
    if (fieldUpdates.length > 0) {
      const mutation = fieldUpdates
        .map(
          (_, i) =>
            `u${i}: updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $f${i}, value: $v${i} }) { clientMutationId }`,
        )
        .join('\n');
      const params = fieldUpdates.map((_, i) => `$f${i}: ID!, $v${i}: ProjectV2FieldValue!`).join(', ');
      /** @type {Record<string, unknown>} */
      const variables = { projectId: project.id, itemId };
      fieldUpdates.forEach(([, field, value], i) => {
        variables[`f${i}`] = field.id;
        variables[`v${i}`] = value;
      });
      graphql(`mutation($projectId: ID!, $itemId: ID!, ${params}) { ${mutation} }`, variables);
    }
  }
  console.log(`  ${changed} issues con cambios`);
}

function syncViews(/** @type {boolean} */ apply) {
  console.log('\n== Vistas');
  const { owner, number } = boardData.PROJECT;
  const existing = new Set(
    graphql('query($owner: String!, $number: Int!) { user(login: $owner) { projectV2(number: $number) { views(first: 50) { nodes { name } } } } }', {
      owner,
      number,
    }).user.projectV2.views.nodes.map((/** @type {any} */ v) => v.name),
  );
  // La API REST de vistas usa los IDs numéricos de los campos, no los de GraphQL.
  const fieldIds = new Map(restAll(`users/${owner}/projectsV2/${number}/fields?per_page=100`).map((f) => [f.name, f.id]));
  const fieldId = (/** @type {string} */ name) => {
    const id = fieldIds.get(name);
    if (id === undefined) throw new Error(`El proyecto no tiene el campo "${name}"`);
    return id;
  };
  for (const view of boardData.VIEWS) {
    if (existing.has(view.name)) continue;
    console.log(`  + ${view.name} (${view.layout}${view.columnBy ? `, columnas por ${view.columnBy}` : ''}${view.filter ? `, filtro "${view.filter}"` : ''})`);
    if (!apply) continue;
    rest('POST', `users/${owner}/projectsV2/${number}/views`, {
      name: view.name,
      layout: view.layout,
      ...(view.filter ? { filter: view.filter } : {}),
      ...(view.fields ? { visible_fields: view.fields.map(fieldId) } : {}),
      ...(view.columnBy ? { vertical_group_by: [fieldId(view.columnBy)] } : {}),
    });
  }
  const extra = [...existing].filter((name) => !boardData.VIEWS.some((v) => v.name === name));
  if (extra.length > 0) console.log(`  ! vistas que no están en board-data.mjs (la API no las borra; se borran en la web): ${extra.join(', ')}`);
}

// ---------------------------------------------------------------------------------------------

const STEPS = { labels: syncLabels, milestones: syncMilestones, project: syncProject, items: syncItems, views: syncViews };

function main() {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false }, step: { type: 'string', multiple: true } } });
  const steps = values.step ?? Object.keys(STEPS);
  for (const step of steps) if (!(step in STEPS)) throw new Error(`Paso desconocido: ${step}. Opciones: ${Object.keys(STEPS).join(', ')}`);
  console.log(values.apply ? 'APLICANDO cambios en GitHub' : 'SIMULACIÓN: no se cambia nada (agregá --apply para aplicar)');
  for (const step of steps) STEPS[/** @type {keyof typeof STEPS} */ (step)](values.apply);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
