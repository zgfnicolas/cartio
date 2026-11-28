// Plugin de OpenCode: aplica la misma política que el guardia de las otras herramientas
// (scripts/agent-guard/policy.mjs) a cada comando de shell antes de ejecutarlo.
//
// Sin verificar en una instalación real (2026-11-28): la documentación de OpenCode V2 describe
// `ctx.permission.hook("evaluate")` con `action`, `resources`, `effect` y `message`, y la
// definición del plugin con `Plugin.define` de `@opencode/plugin`. Acá se exporta el objeto
// directamente para no depender del paquete. Si OpenCode no lo carga, las reglas estáticas
// de opencode.json siguen bloqueando lo crítico.
import { evaluate } from '../../scripts/agent-guard/policy.mjs';

export default {
  id: 'cartio-agent-guard',
  async setup(ctx) {
    await ctx.permission.hook('evaluate', (event) => {
      if (event.action !== 'shell') return;
      for (const command of event.resources ?? []) {
        const verdict = evaluate({ kind: 'shell', command, tool: 'opencode' });
        if (verdict.decision === 'deny') {
          event.effect = 'deny';
          event.message = verdict.reason;
          return;
        }
        if (verdict.decision === 'ask' && event.effect === 'allow') {
          event.effect = 'ask';
          event.message = verdict.reason;
        }
      }
    });
  },
};
