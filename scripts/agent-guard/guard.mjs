#!/usr/bin/env node
// Hook previo a cada acción de un agente, compartido por Claude Code, Antigravity, Codex y Cursor.
// OpenCode no usa comandos: su plugin importa policy.mjs directamente.
//
// Uso: node scripts/agent-guard/guard.mjs --tool=<claude|antigravity|codex|cursor>
// Lee el evento JSON por stdin y responde en el formato de cada herramienta, siempre con exit 0
// (en Codex para Windows un exit 2 se tomó como hook fallido y dejaba pasar).
// Si no entiende la entrada, bloquea: falla cerrada.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluate } from './policy.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SUPPORTED = new Set(['claude', 'antigravity', 'codex', 'cursor']);

/** Ruta del evento → ruta relativa al repo con `/` (en Windows llegan absolutas y con `\`). */
export function normalizePath(/** @type {string} */ raw, root = REPO_ROOT) {
  if (!raw) return '';
  const native = raw.replace(/\//g, '\\').replace(/\\/g, '/');
  const absolute = isAbsolute(native) ? native : resolve(root, native);
  let rel = relative(root, absolute).replace(/\\/g, '/');
  if (rel.startsWith('../')) rel = native.replace(/\\/g, '/'); // fuera del repo: se evalúa tal cual
  return rel;
}

const WRITE_TOOLS = {
  claude: new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']),
  antigravity: new Set(['write_to_file', 'replace_file_content', 'multi_replace_file_content']),
  cursor: new Set(['Write', 'Edit', 'Delete']),
};
const READ_TOOLS = {
  claude: new Set(['Read']),
  antigravity: new Set(['view_file']),
  cursor: new Set(['Read']),
};
const SHELL_TOOLS = {
  claude: new Set(['Bash', 'PowerShell']),
  antigravity: new Set(['run_command']),
  codex: new Set(['Bash', 'shell', 'local_shell', 'exec_command']),
  cursor: new Set(['Shell', 'Terminal']),
};

/** Rutas tocadas por un `apply_patch` de Codex. */
export function patchPaths(/** @type {string} */ patch) {
  return [
    ...patch.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm),
  ].map((m) => (m[1] ?? m[2] ?? '').trim());
}

/**
 * Convierte el evento de cada herramienta en una lista de acciones para la política.
 * @returns {Array<{ kind: 'shell' | 'file', command?: string, path?: string, operation?: 'read' | 'write' }> | null}
 *   null cuando el evento no se entiende (se bloquea).
 */
export function toActions(/** @type {string} */ tool, /** @type {any} */ event, root = REPO_ROOT) {
  if (!event || typeof event !== 'object') return null;
  const file = (/** @type {unknown} */ p, /** @type {'read' | 'write'} */ operation) =>
    typeof p === 'string' && p
      ? { kind: /** @type {const} */ ('file'), path: normalizePath(p, root), operation }
      : null;

  if (tool === 'claude') {
    const name = event.tool_name;
    const input = event.tool_input ?? {};
    if (SHELL_TOOLS.claude.has(name))
      return typeof input.command === 'string' ? [{ kind: 'shell', command: input.command }] : null;
    const op = WRITE_TOOLS.claude.has(name) ? 'write' : READ_TOOLS.claude.has(name) ? 'read' : null;
    if (!op) return []; // otra herramienta (Grep, Glob…): no hay nada que evaluar
    const a = file(input.file_path ?? input.notebook_path, op);
    return a ? [a] : null;
  }

  if (tool === 'antigravity') {
    const name = event.toolCall?.name;
    const args = event.toolCall?.args ?? {};
    if (SHELL_TOOLS.antigravity.has(name))
      return typeof args.CommandLine === 'string'
        ? [{ kind: 'shell', command: args.CommandLine }]
        : null;
    const op = WRITE_TOOLS.antigravity.has(name)
      ? 'write'
      : READ_TOOLS.antigravity.has(name)
        ? 'read'
        : null;
    if (!op) return [];
    const a = file(args.TargetFile ?? args.AbsolutePath ?? args.FilePath, op);
    return a ? [a] : null;
  }

  if (tool === 'codex') {
    const name = event.tool_name;
    const command = event.tool_input?.command;
    if (name === 'apply_patch') {
      const text = Array.isArray(command) ? command.join('\n') : command;
      if (typeof text !== 'string') return null;
      return patchPaths(text).map((p) => ({
        kind: 'file',
        path: normalizePath(p, root),
        operation: 'write',
      }));
    }
    if (SHELL_TOOLS.codex.has(name)) {
      const text = Array.isArray(command) ? command.join(' ') : command;
      return typeof text === 'string' ? [{ kind: 'shell', command: text }] : null;
    }
    return [];
  }

  if (tool === 'cursor') {
    if (typeof event.command === 'string') return [{ kind: 'shell', command: event.command }]; // beforeShellExecution
    const name = event.tool_name;
    const input = event.tool_input ?? {};
    if (SHELL_TOOLS.cursor.has(name))
      return typeof input.command === 'string' ? [{ kind: 'shell', command: input.command }] : null;
    const op = WRITE_TOOLS.cursor.has(name) ? 'write' : READ_TOOLS.cursor.has(name) ? 'read' : null;
    if (!op) return [];
    const a = file(input.file_path ?? input.path ?? input.target_file, op);
    return a ? [a] : null;
  }
  return null;
}

/** Respuesta en el formato de cada herramienta. `null` = no imprimir nada (sigue el flujo normal). */
export function formatResponse(
  /** @type {string} */ tool,
  /** @type {{ decision: string, reason: string }} */ verdict,
) {
  const { decision, reason } = verdict;
  if (tool === 'claude') {
    // "allow" no se devuelve: aprobaría solo y saltearía los permisos de settings.json.
    if (decision === 'allow') return null;
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: decision,
        permissionDecisionReason: reason,
      },
    };
  }
  if (tool === 'antigravity') {
    return { decision: decision === 'ask' ? 'force_ask' : decision, ...(reason ? { reason } : {}) };
  }
  if (tool === 'codex') {
    // El hook de Codex no admite "ask": lo cubren las reglas `prompt` de .codex/rules.
    if (decision !== 'deny') return null;
    return {
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    };
  }
  if (tool === 'cursor') {
    return {
      permission: decision,
      ...(reason ? { user_message: reason, agent_message: reason } : {}),
    };
  }
  return null;
}

function currentBranch(root = REPO_ROOT) {
  try {
    return (
      execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
        timeout: 1500,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim() || null
    );
  } catch {
    return null;
  }
}

/** Evalúa un evento completo. Exportada para los tests. */
export function decide(
  /** @type {string} */ tool,
  /** @type {string} */ rawInput,
  root = REPO_ROOT,
  context = {},
) {
  let event;
  try {
    event = JSON.parse(rawInput);
  } catch {
    return {
      decision: 'deny',
      reason: 'El guardia no pudo leer el evento: bloquea lo que no entiende.',
    };
  }
  const actions = toActions(tool, event, root);
  if (actions === null)
    return {
      decision: 'deny',
      reason: 'El guardia no reconoció la acción: bloquea lo que no entiende.',
    };
  const ctx = {
    currentBranch: () => currentBranch(root),
    fileExists: (/** @type {string} */ p) => existsSync(join(root, p)),
    ...context,
  };
  const rank = { allow: 0, ask: 1, deny: 2 };
  let result = { decision: 'allow', reason: '' };
  for (const action of actions) {
    const v = evaluate({ ...action, tool: /** @type {any} */ (tool) }, ctx);
    if (rank[v.decision] > rank[/** @type {'allow'|'ask'|'deny'} */ (result.decision)]) result = v;
  }
  return result;
}

function main() {
  const flag = process.argv.find((a) => a.startsWith('--tool='));
  const tool = flag?.slice('--tool='.length) ?? '';
  if (!SUPPORTED.has(tool)) {
    process.stderr.write(
      `agent-guard: --tool inválido (${tool || 'vacío'}). Opciones: ${[...SUPPORTED].join(', ')}.\n`,
    );
    process.exit(2);
  }
  /** @type {string} */
  let raw;
  try {
    raw = readFileSync(0, 'utf8');
  } catch {
    raw = '';
  }
  const response = formatResponse(tool, decide(tool, raw));
  if (response) process.stdout.write(`${JSON.stringify(response)}\n`);
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
