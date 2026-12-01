// Política del guardia de agentes de Cartio: decide si una acción de un agente se permite,
// pide confirmación o se bloquea. Es pura: el contexto (rama actual, si un archivo existe)
// llega inyectado, así se testea sin Git ni disco.
//
// Es una barrera contra errores del agente, no contra un agente que quiera esquivarla
// (alias, scripts propios). La red final es la protección de ramas en GitHub.

/** @typedef {'allow' | 'ask' | 'deny'} Decision */
/** @typedef {'claude' | 'antigravity' | 'codex' | 'cursor' | 'opencode'} Tool */
/** @typedef {{ decision: Decision, reason: string }} Verdict */
/**
 * @typedef {{
 *   kind: 'shell' | 'file',
 *   command?: string,
 *   path?: string,
 *   operation?: 'read' | 'write',
 *   tool: Tool,
 * }} Action
 * @typedef {{ currentBranch?: () => string | null, fileExists?: (path: string) => boolean }} Context
 */

export const TOOLS = /** @type {const} */ ([
  'claude',
  'antigravity',
  'codex',
  'cursor',
  'opencode',
]);

const PROTECTED_BRANCHES = new Set(['main', 'develop']);

// En estas herramientas "pedir confirmación" no es confiable en sus modos automáticos (Q30):
// commit, push y PR quedan prohibidos y los hace una persona.
const NO_RELIABLE_ASK = new Set(['cursor', 'codex']);

const ALLOW = /** @type {Verdict} */ ({ decision: 'allow', reason: '' });

const DB_REMINDER =
  'Antes de pedir permiso, explicá qué hace la operación, a qué base apunta, si se puede revertir y el comando exacto.';

const RANK = { allow: 0, ask: 1, deny: 2 };

/** La decisión más restrictiva gana: deny > ask > allow. */
function strictest(/** @type {Verdict[]} */ verdicts) {
  return verdicts.reduce((acc, v) => (RANK[v.decision] > RANK[acc.decision] ? v : acc), ALLOW);
}

const deny = (/** @type {string} */ reason) =>
  /** @type {Verdict} */ ({ decision: 'deny', reason });
const ask = (/** @type {string} */ reason) => /** @type {Verdict} */ ({ decision: 'ask', reason });

/**
 * @param {Action} action
 * @param {Context} [context]
 * @returns {Verdict}
 */
export function evaluate(action, context = {}) {
  if (action.kind === 'shell') return evaluateShell(action.command ?? '', action.tool, context, 0);
  if (action.kind === 'file')
    return evaluateFile(action.path ?? '', action.operation ?? 'write', context);
  return deny('Acción desconocida: el guardia bloquea lo que no entiende.');
}

// ---------------------------------------------------------------------------
// Archivos
// ---------------------------------------------------------------------------

/** Rutas normalizadas: con `/` y relativas a la raíz del repo (las arma guard.mjs). */
const isEnvFile = (/** @type {string} */ p) => {
  const base = p.split('/').pop() ?? '';
  return /^\.env(\..+)?$/i.test(base) && base.toLowerCase() !== '.env.example';
};

const WRITE_DENIED = [
  { test: (/** @type {string} */ p) => /(^|\/)secrets\//i.test(p), what: 'secretos' },
  {
    test: (/** @type {string} */ p) => /^apps\/api\/drizzle\//i.test(p),
    what: 'migraciones (se generan con drizzle-kit, con permiso)',
  },
  {
    test: (/** @type {string} */ p) => /(^|\/)package-lock\.json$/i.test(p),
    what: 'el lockfile (lo escribe npm)',
  },
];

const WRITE_ASKED = [
  /^\.github\/workflows\//i,
  /^docker-compose\.ya?ml$/i,
  /^docker\//i,
  /^\.npmrc$/i,
  /^\.nvmrc$/i,
  /(^|\/)package\.json$/i,
  /^\.claude\/settings(\.local)?\.json$/i,
  /^\.agents\/hooks\.json$/i,
  /^\.codex\//i,
  /^\.cursor\/(hooks|cli)\.json$/i,
  /^opencode\.jsonc?$/i,
  /^\.opencode\/plugins\//i,
  /^\.husky\//i,
  /^scripts\/agent-guard\//i,
];

/** @returns {Verdict} */
function evaluateFile(
  /** @type {string} */ path,
  /** @type {'read' | 'write'} */ operation,
  /** @type {Context} */ context,
) {
  if (!path)
    return deny('No se pudo leer la ruta del archivo: el guardia bloquea lo que no entiende.');
  if (isEnvFile(path)) {
    return deny(
      `Archivo de secretos (${path}). Pedile al usuario que lo modifique; .env.example sí se puede editar.`,
    );
  }
  if (operation === 'read') return ALLOW;

  for (const rule of WRITE_DENIED) {
    if (rule.test(path))
      return deny(`Archivo protegido: ${rule.what} (${path}). Pedile al usuario que lo modifique.`);
  }
  if (
    /^apps\/api\/src\/db\/schema\//i.test(path) &&
    context.fileExists &&
    !context.fileExists(path)
  ) {
    return ask(`Crear un archivo de esquema nuevo (${path}) cambia la base. ${DB_REMINDER}`);
  }
  if (WRITE_ASKED.some((re) => re.test(path))) {
    return ask(
      `${path} es configuración de CI, despliegue, dependencias o agentes: requiere confirmación.`,
    );
  }
  return ALLOW;
}

// ---------------------------------------------------------------------------
// Shell
// ---------------------------------------------------------------------------

/** Parte en comandos simples por `&&`, `||`, `;`, `|`, `&` y saltos de línea fuera de comillas. */
export function splitCommands(/** @type {string} */ input) {
  const parts = [];
  let current = '';
  let quote = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ';' || ch === '\n' || ch === '|' || ch === '&') {
      if (current.trim()) parts.push(current.trim());
      current = '';
      if ((ch === '|' || ch === '&') && input[i + 1] === ch) i++;
      continue;
    }
    current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

/** Separa un comando simple en palabras, respetando comillas. */
export function tokenize(/** @type {string} */ command) {
  const tokens = [];
  let current = '';
  let quote = '';
  let hasToken = false;
  for (const ch of command) {
    if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      hasToken = true;
      continue;
    }
    if (/\s/.test(ch)) {
      if (hasToken || current) tokens.push(current);
      current = '';
      hasToken = false;
      continue;
    }
    current += ch;
  }
  if (hasToken || current) tokens.push(current);
  return tokens;
}

const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'time', 'nohup', 'nice', 'call']);

/** Saca asignaciones de variables y wrappers para llegar al programa real. */
function stripPrefixes(/** @type {string[]} */ tokens) {
  let t = [...tokens];
  for (;;) {
    if (t.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(t[0] ?? '')) t = t.slice(1);
    else if (t.length && WRAPPERS.has(baseName(t[0] ?? ''))) t = t.slice(1);
    else if (baseName(t[0] ?? '') === 'npx')
      t = t.slice(1).filter((x, i) => !(i === 0 && x.startsWith('-')));
    else if (baseName(t[0] ?? '') === 'npm' && t[1] === 'exec')
      t = t.slice(2).filter((x) => x !== '--');
    else break;
  }
  return t;
}

/** `C:\Program Files\Git\bin\git.exe` → `git`. */
function baseName(/** @type {string} */ program) {
  return (program.split(/[\\/]/).pop() ?? '').replace(/\.(exe|cmd|bat|ps1)$/i, '').toLowerCase();
}

const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash']);

/** @returns {Verdict} */
function evaluateShell(
  /** @type {string} */ command,
  /** @type {Tool} */ tool,
  /** @type {Context} */ context,
  /** @type {number} */ depth,
) {
  if (depth > 4) return deny('Comando demasiado anidado: el guardia bloquea lo que no entiende.');
  const verdicts = [];

  // Contenido de $(...) y `...` también se ejecuta.
  for (const m of command.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) {
    verdicts.push(evaluateShell(m[1] ?? m[2] ?? '', tool, context, depth + 1));
  }
  if (/drop\s+database/i.test(command))
    verdicts.push(deny('DROP DATABASE no se ejecuta desde un agente.'));

  for (const simple of splitCommands(command)) {
    const tokens = stripPrefixes(tokenize(simple));
    if (tokens.length === 0) continue;
    const program = baseName(tokens[0] ?? '');
    const args = tokens.slice(1);

    // bash -c "…", sh -c, pwsh -Command, cmd /c: se evalúa lo que ejecutan.
    if (
      SHELLS.has(program) ||
      program === 'pwsh' ||
      program === 'powershell' ||
      program === 'cmd'
    ) {
      const flagIndex = args.findIndex((a) => /^(-c|-command|\/c|\/k)$/i.test(a));
      if (flagIndex >= 0)
        verdicts.push(evaluateShell(args.slice(flagIndex + 1).join(' '), tool, context, depth + 1));
      continue;
    }

    verdicts.push(evaluateEnvAccess(tokens));
    verdicts.push(evaluateProgram(program, args, tool, context));
  }
  return strictest(verdicts);
}

/** Cualquier mención a un .env real en un comando (cat, type, cp, Get-Content…) se bloquea. */
function evaluateEnvAccess(/** @type {string[]} */ tokens) {
  const hit = tokens.find((t) => isEnvFile(t.replace(/\\/g, '/').replace(/^[<>]+/, '')));
  return hit
    ? deny(`El comando toca un archivo de secretos (${hit}). Pedile al usuario que lo haga.`)
    : ALLOW;
}

/** @returns {Verdict} */
function evaluateProgram(
  /** @type {string} */ program,
  /** @type {string[]} */ args,
  /** @type {Tool} */ tool,
  /** @type {Context} */ context,
) {
  switch (program) {
    case 'git':
      return evaluateGit(args, tool, context);
    case 'gh':
      return evaluateGh(args, tool);
    case 'drizzle-kit':
      return evaluateDrizzleKit(args);
    case 'npm':
    case 'pnpm':
    case 'yarn':
      return evaluatePackageManager(args);
    case 'docker':
      return args[0] === 'compose' ? evaluateCompose(args.slice(1)) : evaluateDocker(args);
    case 'docker-compose':
      return evaluateCompose(args);
    case 'dropdb':
      return deny('dropdb no se ejecuta desde un agente.');
    case 'psql':
    case 'pg_dump':
    case 'pg_restore':
      return args.some((a) => /supabase/i.test(a))
        ? deny(`${program} contra Supabase no se ejecuta desde un agente. Lo hace el usuario.`)
        : ask(`${program} opera sobre una base. ${DB_REMINDER}`);
    case 'rm':
    case 'rmdir':
    case 'del':
    case 'remove-item':
      return isRecursiveForce(args)
        ? deny('Un borrado recursivo forzado no se ejecuta desde un agente.')
        : ask('Borrar archivos requiere confirmación.');
    default:
      return ALLOW;
  }
}

function isRecursiveForce(/** @type {string[]} */ args) {
  const flags = args.filter((a) => a.startsWith('-')).join(' ');
  return (
    /(^|\s)-[a-z]*r[a-z]*f|(^|\s)-[a-z]*f[a-z]*r/i.test(flags) ||
    (/-r\b|--recursive|-recurse/i.test(flags) && /-f\b|--force/i.test(flags))
  );
}

// --- git --------------------------------------------------------------------

/** Saca las opciones globales de git (`-C dir`, `-c k=v`, `--no-pager`…) y devuelve el subcomando. */
function gitSubcommand(/** @type {string[]} */ args) {
  let i = 0;
  while (i < args.length) {
    const a = args[i] ?? '';
    if (a === '-C' || a === '-c' || a === '--git-dir' || a === '--work-tree' || a === '--namespace')
      i += 2;
    else if (a.startsWith('-')) i += 1;
    else break;
  }
  return { sub: args[i] ?? '', rest: args.slice(i + 1) };
}

/** @returns {Verdict} */
function evaluateGit(
  /** @type {string[]} */ args,
  /** @type {Tool} */ tool,
  /** @type {Context} */ context,
) {
  const { sub, rest } = gitSubcommand(args);
  const personOnly = NO_RELIABLE_ASK.has(tool);
  switch (sub) {
    case 'push': {
      const target = pushTargetsProtected(rest, context);
      if (target)
        return deny(`No se hace push directo a ${target}: abrí un PR (Gitflow, ADR 0010).`);
      return personOnly
        ? deny(`git push desde ${tool} lo hace una persona: pedíselo al usuario.`)
        : ask('git push requiere la confirmación del usuario.');
    }
    case 'commit':
      return personOnly
        ? deny(`git commit desde ${tool} lo hace una persona: pedíselo al usuario.`)
        : ask('git commit requiere la confirmación del usuario.');
    case 'merge':
    case 'rebase':
    case 'tag':
    case 'checkout':
    case 'switch':
    case 'reset':
    case 'restore':
    case 'clean':
    case 'cherry-pick':
    case 'revert':
    case 'filter-branch':
    case 'filter-repo':
    case 'am':
      return ask(
        `git ${sub} cambia el repositorio o la historia: requiere la confirmación del usuario.`,
      );
    case 'branch':
      return rest.some((a) => /^(-d|-D|--delete|-m|-M|--move|-f|--force)$/.test(a))
        ? ask('Borrar, renombrar o forzar una rama requiere la confirmación del usuario.')
        : ALLOW;
    case 'stash':
      return ['drop', 'clear', 'pop'].includes(rest[0] ?? '')
        ? ask(`git stash ${rest[0]} puede perder cambios: requiere confirmación.`)
        : ALLOW;
    default:
      return ALLOW;
  }
}

/** Devuelve la rama protegida a la que apunta un push, o null. */
function pushTargetsProtected(/** @type {string[]} */ rest, /** @type {Context} */ context) {
  if (rest.some((a) => a === '--all' || a === '--mirror')) return 'todas las ramas';
  const positional = [];
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i] ?? '';
    if (a === '-o' || a === '--push-option' || a === '--repo' || a === '--receive-pack') {
      i++;
      continue;
    }
    if (!a.startsWith('-')) positional.push(a);
  }
  const refspecs = positional.slice(1); // el primero es el remoto
  const branchOf = (/** @type {string} */ ref) =>
    ref.replace(/^\+/, '').replace(/^refs\/heads\//, '');

  for (const spec of refspecs) {
    const dst = spec.includes(':') ? spec.slice(spec.indexOf(':') + 1) : spec;
    const name = branchOf(dst || spec);
    if (name === 'HEAD') {
      const current = context.currentBranch?.() ?? null;
      if (current && PROTECTED_BRANCHES.has(current)) return current;
      continue;
    }
    if (PROTECTED_BRANCHES.has(name)) return name;
  }
  if (refspecs.length === 0) {
    const current = context.currentBranch?.() ?? null;
    if (current && PROTECTED_BRANCHES.has(current)) return current;
  }
  return null;
}

// --- gh ---------------------------------------------------------------------

/** @returns {Verdict} */
function evaluateGh(/** @type {string[]} */ args, /** @type {Tool} */ tool) {
  const [group, action] = args;
  if (group === 'repo' && (action === 'delete' || action === 'archive'))
    return deny(`gh repo ${action} no se ejecuta desde un agente.`);
  if (group === 'pr' && (action === 'create' || action === 'merge')) {
    return NO_RELIABLE_ASK.has(tool)
      ? deny(`gh pr ${action} desde ${tool} lo hace una persona: pedíselo al usuario.`)
      : ask(`gh pr ${action} requiere la confirmación del usuario.`);
  }
  if (
    (group === 'pr' || group === 'issue') &&
    ['close', 'reopen', 'edit', 'comment', 'review', 'delete'].includes(action ?? '')
  ) {
    return ask(`gh ${group} ${action} publica en GitHub: requiere confirmación.`);
  }
  if (group === 'release' || (group === 'issue' && action === 'create'))
    return ask(`gh ${group} ${action ?? ''} publica en GitHub: requiere confirmación.`);
  if (group === 'api' && args.some((a) => /^(-X|--method)$/i.test(a)))
    return ask('gh api con un método explícito puede modificar GitHub: requiere confirmación.');
  return ALLOW;
}

// --- base de datos y paquetes ----------------------------------------------

/** @returns {Verdict} */
function evaluateDrizzleKit(/** @type {string[]} */ args) {
  const sub = args.find((a) => !a.startsWith('-')) ?? '';
  if (sub === 'push')
    return deny(
      'drizzle-kit push no se usa nunca (ADR 0003): las migraciones se generan y se revisan.',
    );
  if (['generate', 'migrate', 'drop', 'up'].includes(sub))
    return ask(`drizzle-kit ${sub} cambia el esquema o las migraciones. ${DB_REMINDER}`);
  return ALLOW;
}

const INSTALL = new Set([
  'install',
  'i',
  'in',
  'add',
  'isntall',
  'uninstall',
  'un',
  'remove',
  'rm',
  'r',
  'update',
  'up',
  'upgrade',
  'dedupe',
  'link',
]);

/** @returns {Verdict} */
function evaluatePackageManager(/** @type {string[]} */ args) {
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? '';
    if (/^(-w|--workspace|--prefix|-C|--filter)$/.test(a)) {
      i++;
      continue;
    }
    if (!a.startsWith('-')) positional.push(a);
  }
  const [sub, script] = positional;
  if (INSTALL.has(sub ?? ''))
    return ask(
      'Agregar, quitar o actualizar dependencias requiere confirmación (CONTRIBUTING.md, docs/stack.md).',
    );
  if (sub === 'audit' && args.includes('fix'))
    return ask('npm audit fix cambia dependencias: requiere confirmación.');
  if ((sub === 'run' || sub === 'run-script') && /^db:/.test(script ?? ''))
    return ask(`npm run ${script} opera sobre la base. ${DB_REMINDER}`);
  if (sub === 'publish' || sub === 'unpublish' || sub === 'deprecate')
    return deny(`npm ${sub} no se ejecuta desde un agente.`);
  return ALLOW;
}

/** @returns {Verdict} */
function evaluateCompose(/** @type {string[]} */ args) {
  const sub = args.find((a) => !a.startsWith('-')) ?? '';
  if (
    sub === 'down' &&
    args.some((a) => a === '-v' || a === '--volumes' || /^-[a-z]*v[a-z]*$/i.test(a))
  ) {
    return deny('docker compose down -v borra el volumen de la base local: lo hace el usuario.');
  }
  if (['up', 'down', 'build', 'rm', 'restart', 'stop', 'pull'].includes(sub))
    return ask(`docker compose ${sub} cambia los servicios locales: requiere confirmación.`);
  return ALLOW;
}

/** @returns {Verdict} */
function evaluateDocker(/** @type {string[]} */ args) {
  const [group, action] = args;
  if (group === 'volume' && (action === 'rm' || action === 'prune'))
    return deny('Borrar volúmenes de Docker lo hace el usuario.');
  if (group === 'system' && action === 'prune' && args.includes('--volumes'))
    return deny('Borrar volúmenes de Docker lo hace el usuario.');
  if (
    ['rm', 'rmi', 'stop', 'kill'].includes(group ?? '') ||
    (group === 'system' && action === 'prune')
  ) {
    return ask(
      `docker ${group} ${action ?? ''} cambia los contenedores locales: requiere confirmación.`,
    );
  }
  return ALLOW;
}
