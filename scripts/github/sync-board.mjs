#!/usr/bin/env node
// Lleva el tablero de GitHub de Cartio al estado de board-data.mjs: etiquetas, milestones,
// campos y vistas del proyecto, y relleno de los issues (spec #119, plan docs/plans/120-project-board-labels-milestones.md).
//
// Por defecto es una simulación: muestra lo que cambiaría y no toca nada. Con --apply lo aplica.
// Es idempotente. En los issues solo completa lo vacío: no pisa un Status, una Semana, una
// Prioridad ni un milestone que alguien ya cambió a mano, y nunca saca etiquetas.
// La configuración sí se alinea con board-data.mjs: color y descripción de las etiquetas,
// descripción y vencimiento de los milestones. Las opciones de Status y Prioridad se
// reemplazan solo si ningún item tiene valor en ese campo; si no, avisa y no las toca.
// Las vistas solo se crean: la API no las edita ni las borra.
//
// Uso: node scripts/github/sync-board.mjs [--step labels|milestones|project|items|views] [--apply]
// Necesita `gh` autenticado con los scopes `repo` y `project`.
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import * as boardData from './board-data.mjs';
import { graphql, rest, restAll } from './gh.mjs';

/**
 * @typedef {{ labels: string[], milestone: string | null, status: string, week: number | null, priority: string | null }} DesiredIssue
 *
 * Lo que el script lee de GitHub (solo los campos que usa).
 * @typedef {{ name: string, color: string, description: string | null }} GhLabel
 * @typedef {{ number: number, title: string, description: string | null, due_on: string | null }} GhMilestone
 * @typedef {{ number: number, node_id: string, state: 'open' | 'closed', labels: { name: string }[], milestone: { title: string } | null, pull_request?: object }} GhIssue
 * @typedef {{ id: number, name: string }} GhRestField
 * @typedef {{ id: string, name: string, dataType: string, options?: { id: string, name: string }[], configuration?: { iterations: { id: string, title: string }[] } }} ProjectField
 * @typedef {{ id: string, title: string, repositories: { nodes: { nameWithOwner: string }[] }, fields: { nodes: ProjectField[] } }} Project
 * @typedef {{ id: string, values: Map<string, string> }} ProjectItem
 * @typedef {{ field: 'Status' | 'Prioridad' | 'Semana', value: string | number }} FieldChange
 * @typedef {{ missingLabels: string[], setMilestone: string | null, keptMilestone: string | null, addToProject: boolean, fields: FieldChange[] }} IssueDiff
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
    if (desired.has(number))
      throw new Error(`El issue #${number} aparece dos veces en los datos del tablero`);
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

/**
 * Qué hay que completar en un issue. Función pura: solo completa lo vacío, nunca saca
 * etiquetas ni pisa un milestone o un campo del proyecto que ya tiene valor.
 * @param {DesiredIssue} want
 * @param {{ labels: string[], milestone: string | null }} issue
 * @param {Map<string, string> | null} itemValues valores del item en el proyecto, o null si no está
 * @returns {IssueDiff}
 */
export function diffIssue(want, issue, itemValues) {
  const values = itemValues ?? new Map();
  /** @type {FieldChange[]} */
  const fields = [];
  if (!values.get('Status')) fields.push({ field: 'Status', value: want.status });
  if (want.priority && !values.get('Prioridad'))
    fields.push({ field: 'Prioridad', value: want.priority });
  if (want.week && !values.get('Semana')) fields.push({ field: 'Semana', value: want.week });
  return {
    missingLabels: want.labels.filter((l) => !issue.labels.includes(l)),
    setMilestone: want.milestone && !issue.milestone ? want.milestone : null,
    keptMilestone:
      want.milestone && issue.milestone && issue.milestone !== want.milestone
        ? issue.milestone
        : null,
    addToProject: itemValues === null,
    fields,
  };
}

// ---------------------------------------------------------------------------------------------
// Rutas del repo

const repoPath = `repos/${boardData.REPO.owner}/${boardData.REPO.name}`;
const repoName = `${boardData.REPO.owner}/${boardData.REPO.name}`;
const enc = encodeURIComponent;

/** @returns {GhIssue[]} */
const issuesWithLabel = (/** @type {string} */ label) =>
  /** @type {GhIssue[]} */ (
    restAll(`${repoPath}/issues?state=all&per_page=100&labels=${enc(label)}`)
  );

// ---------------------------------------------------------------------------------------------
// Pasos

function syncLabels(/** @type {boolean} */ apply) {
  console.log('\n== Etiquetas');
  const labels = /** @type {GhLabel[]} */ (restAll(`${repoPath}/labels?per_page=100`));
  const existing = new Map(labels.map((l) => [l.name, l]));
  for (const label of boardData.LABELS) {
    const current = existing.get(label.name);
    if (!current) {
      console.log(`  + ${label.name}`);
      if (apply) rest('POST', `${repoPath}/labels`, label);
    } else if (
      current.color.toUpperCase() !== label.color ||
      (current.description ?? '') !== label.description
    ) {
      console.log(
        `  ~ ${label.name}: ${current.color} "${current.description ?? ''}" → ${label.color} "${label.description}"`,
      );
      if (apply)
        rest('PATCH', `${repoPath}/labels/${enc(label.name)}`, {
          color: label.color,
          description: label.description,
        });
    }
  }
  for (const [from, to] of Object.entries(boardData.LABEL_MIGRATIONS)) {
    if (!existing.has(from)) continue;
    const items = issuesWithLabel(from);
    console.log(
      `  → ${from} pasa a ${to} en ${items.map((i) => `#${i.number}`).join(', ') || 'ningún issue'}, y se borra`,
    );
    if (apply) {
      // Si un POST falla, el script corta antes del DELETE: se puede volver a correr.
      for (const item of items)
        rest('POST', `${repoPath}/issues/${item.number}/labels`, { labels: [to] });
      rest('DELETE', `${repoPath}/labels/${enc(from)}`);
    }
  }
  for (const name of boardData.LABELS_TO_DELETE) {
    if (!existing.has(name)) continue;
    const items = issuesWithLabel(name);
    if (items.length > 0) {
      console.log(
        `  ! ${name} no se borra: la usan ${items.map((i) => `#${i.number}`).join(', ')}`,
      );
      continue;
    }
    console.log(`  - ${name}`);
    if (apply) rest('DELETE', `${repoPath}/labels/${enc(name)}`);
  }
}

function syncMilestones(/** @type {boolean} */ apply) {
  console.log('\n== Milestones');
  const milestones = /** @type {GhMilestone[]} */ (
    restAll(`${repoPath}/milestones?state=all&per_page=100`)
  );
  const existing = new Map(milestones.map((m) => [m.title, m]));
  for (const milestone of boardData.MILESTONES) {
    const body = {
      title: milestone.title,
      description: milestone.description,
      ...(milestone.dueOn ? { due_on: milestone.dueOn } : {}),
    };
    const current = existing.get(milestone.title);
    if (!current) {
      console.log(
        `  + ${milestone.title}${milestone.dueOn ? ` (vence ${milestone.dueOn.slice(0, 10)})` : ''}`,
      );
      if (apply) rest('POST', `${repoPath}/milestones`, body);
    } else if (
      (current.description ?? '') !== milestone.description ||
      current.due_on?.slice(0, 10) !== milestone.dueOn?.slice(0, 10)
    ) {
      console.log(
        `  ~ ${milestone.title}: vence ${current.due_on?.slice(0, 10) ?? '-'} → ${milestone.dueOn?.slice(0, 10) ?? '-'}, o cambia la descripción`,
      );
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
      ... on ProjectV2IterationField { configuration { iterations { id title } } }
    } }
  } }
}`;

function loadProject() {
  const data = /** @type {{ repository: { id: string }, user: { projectV2: Project } }} */ (
    graphql(PROJECT_QUERY, {
      owner: boardData.PROJECT.owner,
      number: boardData.PROJECT.number,
      repoOwner: boardData.REPO.owner,
      repoName: boardData.REPO.name,
    })
  );
  const project = data.user.projectV2;
  const fields = new Map(project.fields.nodes.filter((f) => f.name).map((f) => [f.name, f]));
  return { project, repositoryId: data.repository.id, fields };
}

/** @returns {ProjectField} */
const requireField = (
  /** @type {Map<string, ProjectField>} */ fields,
  /** @type {string} */ name,
) => {
  const field = fields.get(name);
  if (!field)
    throw new Error(`El proyecto #${boardData.PROJECT.number} no tiene el campo "${name}"`);
  return field;
};

const optionNames = (/** @type {ProjectField | undefined} */ field) =>
  (field?.options ?? []).map((o) => o.name).join(',');
const names = (/** @type {{ name: string }[]} */ options) => options.map((o) => o.name).join(',');

function syncProject(/** @type {boolean} */ apply) {
  console.log(`\n== Proyecto #${boardData.PROJECT.number}`);
  const { project, repositoryId, fields } = loadProject();
  /**
   * @param {string} message
   * @param {string} mutation nombre del campo de la mutación, por ejemplo `updateProjectV2`
   * @param {string} inputType tipo de su input, por ejemplo `UpdateProjectV2Input`
   * @param {Record<string, unknown>} input
   */
  const run = (message, mutation, inputType, input) => {
    console.log(`  ${message}`);
    if (apply)
      graphql(
        `mutation($input: ${inputType}!) { ${mutation}(input: $input) { clientMutationId } }`,
        { input },
      );
  };

  if (project.title !== boardData.PROJECT.title) {
    run(
      `~ título: "${project.title}" → "${boardData.PROJECT.title}"`,
      'updateProjectV2',
      'UpdateProjectV2Input',
      {
        projectId: project.id,
        title: boardData.PROJECT.title,
      },
    );
  }
  if (!project.repositories.nodes.some((r) => r.nameWithOwner === repoName)) {
    run(
      `+ vínculo con ${repoName}`,
      'linkProjectV2ToRepository',
      'LinkProjectV2ToRepositoryInput',
      { projectId: project.id, repositoryId },
    );
  }

  // Reemplazar las opciones de un campo les cambia los IDs y borra el valor de cada item:
  // solo se hace si nadie usa todavía ese campo.
  const items = [...loadProjectItems().values()];
  const inUse = (/** @type {string} */ fieldName) =>
    items.filter((i) => i.values.has(fieldName)).length;

  const status = requireField(fields, 'Status');
  if (optionNames(status) !== names(boardData.STATUS_OPTIONS)) {
    const used = inUse('Status');
    if (used > 0) {
      console.log(
        `  ! Status tiene opciones distintas de board-data.mjs (${optionNames(status)}), pero ${used} items ya lo usan: no se reemplazan`,
      );
    } else {
      run(
        `~ Status: ${optionNames(status)} → ${names(boardData.STATUS_OPTIONS)}`,
        'updateProjectV2Field',
        'UpdateProjectV2FieldInput',
        {
          fieldId: status.id,
          singleSelectOptions: boardData.STATUS_OPTIONS,
        },
      );
    }
  }

  const priority =
    fields.get(boardData.PRIORITY_FIELD.name) ?? fields.get(boardData.PRIORITY_FIELD.from);
  if (
    priority &&
    (priority.name !== boardData.PRIORITY_FIELD.name ||
      optionNames(priority) !== names(boardData.PRIORITY_OPTIONS))
  ) {
    const used = inUse(priority.name);
    if (used > 0) {
      console.log(
        `  ! ${priority.name} tiene opciones distintas de board-data.mjs, pero ${used} items ya lo usan: no se reemplazan`,
      );
    } else {
      run(
        `~ ${priority.name} → ${boardData.PRIORITY_FIELD.name} (${names(boardData.PRIORITY_OPTIONS)})`,
        'updateProjectV2Field',
        'UpdateProjectV2FieldInput',
        {
          fieldId: priority.id,
          name: boardData.PRIORITY_FIELD.name,
          singleSelectOptions: boardData.PRIORITY_OPTIONS,
        },
      );
    }
  }

  const size = fields.get(boardData.SIZE_FIELD.from);
  if (size && !fields.has(boardData.SIZE_FIELD.name)) {
    run(
      `~ ${size.name} → ${boardData.SIZE_FIELD.name}`,
      'updateProjectV2Field',
      'UpdateProjectV2FieldInput',
      {
        fieldId: size.id,
        name: boardData.SIZE_FIELD.name,
      },
    );
  }

  if (!fields.has(boardData.ITERATION_FIELD.name)) {
    const { name, startDate, duration, iterations } = boardData.ITERATION_FIELD;
    run(
      `+ campo ${name}: ${iterations.map((i) => `${i.title} (${i.startDate})`).join(', ')}`,
      'createProjectV2Field',
      'CreateProjectV2FieldInput',
      {
        projectId: project.id,
        dataType: 'ITERATION',
        name,
        iterationConfiguration: { startDate, duration, iterations },
      },
    );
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

/**
 * @typedef {{ name?: string, title?: string, field?: { name?: string } }} GqlFieldValue
 * @typedef {{ id: string, content: { number?: number, repository?: { nameWithOwner: string } } | null, fieldValues: { nodes: GqlFieldValue[] } }} GqlItem
 * @typedef {{ pageInfo: { hasNextPage: boolean, endCursor: string | null }, nodes: GqlItem[] }} GqlItemPage
 */

/** @returns {Map<number, ProjectItem>} issues de este repo cargados en el proyecto */
function loadProjectItems() {
  /** @type {Map<number, ProjectItem>} */
  const items = new Map();
  /** @type {string | null} */
  let after = null;
  do {
    const data = /** @type {{ user: { projectV2: { items: GqlItemPage } } }} */ (
      graphql(ITEMS_QUERY, {
        owner: boardData.PROJECT.owner,
        number: boardData.PROJECT.number,
        after,
      })
    );
    const page = data.user.projectV2.items;
    for (const node of page.nodes) {
      const number = node.content?.number;
      if (node.content?.repository?.nameWithOwner !== repoName || number === undefined) continue;
      /** @type {Map<string, string>} */
      const values = new Map();
      for (const v of node.fieldValues.nodes) {
        const value = v.name ?? v.title;
        if (v.field?.name && value) values.set(v.field.name, value);
      }
      items.set(number, { id: node.id, values });
    }
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return items;
}

function syncItems(/** @type {boolean} */ apply) {
  console.log('\n== Relleno de los issues');
  const desired = buildDesiredState();
  const allIssues = /** @type {GhIssue[]} */ (restAll(`${repoPath}/issues?state=all&per_page=100`));
  const issues = new Map(allIssues.filter((i) => !i.pull_request).map((i) => [i.number, i]));
  const milestoneList = /** @type {GhMilestone[]} */ (
    restAll(`${repoPath}/milestones?state=all&per_page=100`)
  );
  const milestones = new Map(milestoneList.map((m) => [m.title, m.number]));
  const { project, fields } = loadProject();
  const items = loadProjectItems();

  const uncovered = [...issues.values()]
    .filter((i) => i.state === 'open' && !desired.has(i.number))
    .map((i) => `#${i.number}`);
  if (uncovered.length > 0)
    console.log(
      `  ! issues abiertos que no están en board-data.mjs (no se tocan): ${uncovered.join(', ')}`,
    );

  /** @type {Record<FieldChange['field'], ProjectField | undefined>} */
  const projectFields = {
    Status: fields.get('Status'),
    Prioridad: fields.get(boardData.PRIORITY_FIELD.name),
    Semana: fields.get(boardData.ITERATION_FIELD.name),
  };
  /** @returns {Record<string, string> | null} el valor para la API, o null si la opción no existe */
  const apiValue = (/** @type {FieldChange} */ change) => {
    const field = projectFields[change.field];
    if (change.field === 'Semana') {
      const id = field?.configuration?.iterations.find(
        (i) => i.title === `Semana ${change.value}`,
      )?.id;
      return id ? { iterationId: id } : null;
    }
    const id = field?.options?.find((o) => o.name === change.value)?.id;
    return id ? { singleSelectOptionId: id } : null;
  };

  let changed = 0;
  for (const [number, want] of desired) {
    const issue = issues.get(number);
    if (!issue) {
      console.log(`  ! #${number} no existe en GitHub`);
      continue;
    }
    const item = items.get(number);
    const diff = diffIssue(
      want,
      { labels: issue.labels.map((l) => l.name), milestone: issue.milestone?.title ?? null },
      item?.values ?? null,
    );
    if (diff.keptMilestone)
      console.log(`  ! #${number} ya tiene el milestone "${diff.keptMilestone}": no se cambia`);

    const changes = [];
    if (diff.missingLabels.length > 0) changes.push(`+ ${diff.missingLabels.join(', ')}`);
    if (diff.setMilestone) changes.push(`milestone ${diff.setMilestone}`);
    if (diff.addToProject) changes.push('al proyecto');
    if (diff.fields.length > 0)
      changes.push(
        diff.fields
          .map((f) => (f.field === 'Semana' ? `Semana ${f.value}` : `${f.field}=${f.value}`))
          .join(', '),
      );
    if (changes.length === 0) continue;

    changed++;
    console.log(
      `  #${number} ${issue.state === 'closed' ? '(cerrado) ' : ''}${changes.join(' · ')}`,
    );
    if (!apply) continue;

    // POST agrega etiquetas sin pisar las que alguien sume mientras corre el script.
    if (diff.missingLabels.length > 0)
      rest('POST', `${repoPath}/issues/${number}/labels`, { labels: diff.missingLabels });
    if (diff.setMilestone) {
      const milestoneNumber = milestones.get(diff.setMilestone);
      if (milestoneNumber === undefined)
        throw new Error(
          `No existe el milestone "${diff.setMilestone}": corré antes --step milestones --apply`,
        );
      rest('PATCH', `${repoPath}/issues/${number}`, { milestone: milestoneNumber });
    }
    const itemId =
      item?.id ??
      /** @type {{ addProjectV2ItemById: { item: { id: string } } }} */ (
        graphql(
          'mutation($input: AddProjectV2ItemByIdInput!) { addProjectV2ItemById(input: $input) { item { id } } }',
          {
            input: { projectId: project.id, contentId: issue.node_id },
          },
        )
      ).addProjectV2ItemById.item.id;
    if (diff.fields.length === 0) continue;

    /** @type {Record<string, unknown>} */
    const variables = { projectId: project.id, itemId };
    const updates = diff.fields.map((change, i) => {
      const field = projectFields[change.field];
      const value = apiValue(change);
      if (!field || !value)
        throw new Error(
          `Falta el campo u opción ${change.field}=${change.value}: corré antes --step project --apply`,
        );
      variables[`f${i}`] = field.id;
      variables[`v${i}`] = value;
      return `u${i}: updateProjectV2ItemFieldValue(input: { projectId: $projectId, itemId: $itemId, fieldId: $f${i}, value: $v${i} }) { clientMutationId }`;
    });
    const params = diff.fields
      .map((_, i) => `$f${i}: ID!, $v${i}: ProjectV2FieldValue!`)
      .join(', ');
    graphql(
      `mutation($projectId: ID!, $itemId: ID!, ${params}) { ${updates.join('\n')} }`,
      variables,
    );
  }
  console.log(`  ${changed} issues con cambios`);
}

function syncViews(/** @type {boolean} */ apply) {
  console.log('\n== Vistas');
  const { owner, number } = boardData.PROJECT;
  const data = /** @type {{ user: { projectV2: { views: { nodes: { name: string }[] } } } }} */ (
    graphql(
      'query($owner: String!, $number: Int!) { user(login: $owner) { projectV2(number: $number) { views(first: 50) { nodes { name } } } } }',
      {
        owner,
        number,
      },
    )
  );
  const existing = new Set(data.user.projectV2.views.nodes.map((v) => v.name));
  // La API REST de vistas usa los IDs numéricos de los campos, no los de GraphQL.
  const restFields = /** @type {GhRestField[]} */ (
    restAll(`users/${owner}/projectsV2/${number}/fields?per_page=100`)
  );
  const fieldIds = new Map(restFields.map((f) => [f.name, f.id]));
  const fieldId = (/** @type {string} */ name) => {
    const id = fieldIds.get(name);
    if (id === undefined) throw new Error(`El proyecto no tiene el campo "${name}"`);
    return id;
  };
  for (const view of boardData.VIEWS) {
    if (existing.has(view.name)) continue;
    console.log(
      `  + ${view.name} (${view.layout}${view.columnBy ? `, columnas por ${view.columnBy}` : ''}${view.filter ? `, filtro "${view.filter}"` : ''})`,
    );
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
  if (extra.length > 0)
    console.log(
      `  ! vistas que no están en board-data.mjs (la API no las borra; se borran en la web): ${extra.join(', ')}`,
    );
}

// ---------------------------------------------------------------------------------------------

const STEPS = {
  labels: syncLabels,
  milestones: syncMilestones,
  project: syncProject,
  items: syncItems,
  views: syncViews,
};

function main() {
  const { values } = parseArgs({
    options: {
      apply: { type: 'boolean', default: false },
      step: { type: 'string', multiple: true },
    },
  });
  const steps = values.step ?? Object.keys(STEPS);
  for (const step of steps)
    if (!(step in STEPS))
      throw new Error(`Paso desconocido: ${step}. Opciones: ${Object.keys(STEPS).join(', ')}`);
  console.log(
    values.apply
      ? 'APLICANDO cambios en GitHub'
      : 'SIMULACIÓN: no se cambia nada (agregá --apply para aplicar)',
  );
  for (const step of steps) STEPS[/** @type {keyof typeof STEPS} */ (step)](values.apply);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
