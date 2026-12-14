import axe from 'axe-core';

// jsdom no calcula colores ni tamaños: el contraste está calculado en docs/design.md › Color y las
// áreas táctiles se miden en Chromium.
const RULES_JSDOM_CANNOT_CHECK = {
  'color-contrast': { enabled: false },
  'target-size': { enabled: false },
};

/** Falla con la lista de violaciones de accesibilidad que axe encuentra dentro de `container`. */
export async function expectNoAxeViolations(container: Element): Promise<void> {
  const { violations } = await axe.run(container, { rules: RULES_JSDOM_CANNOT_CHECK });
  if (violations.length === 0) return;

  const report = violations.flatMap(({ id, help, helpUrl, nodes }) =>
    nodes.map(
      (node) => `- ${id} en ${node.target.join(' ')}: ${help} (${helpUrl})\n  ${node.html}`,
    ),
  );
  throw new Error(`axe encontró violaciones de accesibilidad:\n${report.join('\n')}`);
}
