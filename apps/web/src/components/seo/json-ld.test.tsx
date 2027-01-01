import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { JsonLd } from './json-ld';

describe('JsonLd (#449)', () => {
  it('un texto del comercio no puede cerrar la etiqueta', () => {
    const name = '</script><script>alert(1)</script>';
    const { container } = render(<JsonLd data={{ name }} />);

    expect(container.querySelectorAll('script')).toHaveLength(1);
    const raw = container.querySelector('script')!.innerHTML;
    expect(raw).not.toContain('<');
    expect(JSON.parse(raw)).toEqual({ name });
  });
});
