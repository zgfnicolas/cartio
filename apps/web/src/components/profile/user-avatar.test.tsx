import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { expectNoAxeViolations } from '../../../test/axe';
import { UserAvatar } from './user-avatar';

const photoUrl = 'https://storage.test/avatars/ana.webp';
const otherUrl = 'https://storage.test/avatars/ana-nueva.webp';

const initialOf = (container: HTMLElement) =>
  container.querySelector('[data-slot="avatar-initial"]');

describe('UserAvatar', () => {
  it('con foto muestra la imagen con su texto alternativo y sin referrer', async () => {
    const { container } = render(<UserAvatar name="Ana" photoUrl={photoUrl} alt="Tu foto" />);

    const image = screen.getByRole('img', { name: 'Tu foto' });
    expect(image.getAttribute('src')).toBe(photoUrl);
    expect(image.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(initialOf(container)).toBeNull();
    await expectNoAxeViolations(container);
  });

  it('sin foto muestra la inicial, decorativa', async () => {
    const { container } = render(<UserAvatar name="Ana" photoUrl={null} alt="Tu foto" />);

    expect(screen.queryByRole('img')).toBeNull();
    const initial = initialOf(container);
    expect(initial?.textContent).toBe('A');
    expect(initial?.getAttribute('aria-hidden')).toBe('true');
    expect(initial?.classList).toContain('bg-blue-soft');
    await expectNoAxeViolations(container);
  });

  it.each([
    ['ana', 'A'],
    ['álvaro', 'Á'],
    ['  Ñandú', 'Ñ'],
    ['🙂 Sofi', '🙂'],
    ['', ''],
  ])('la inicial de %j es %j', (name, initial) => {
    const { container } = render(<UserAvatar name={name} photoUrl={null} alt="" />);
    expect(initialOf(container)?.textContent).toBe(initial);
  });

  it('si la foto no carga vuelve a la inicial', () => {
    const { container } = render(<UserAvatar name="Ana" photoUrl={photoUrl} alt="Tu foto" />);

    fireEvent.error(screen.getByRole('img', { name: 'Tu foto' }));

    expect(screen.queryByRole('img')).toBeNull();
    expect(initialOf(container)?.textContent).toBe('A');
  });

  it('si cambia la URL de la foto, vuelve a intentarla', () => {
    const { container, rerender } = render(
      <UserAvatar name="Ana" photoUrl={photoUrl} alt="Tu foto" />,
    );
    fireEvent.error(screen.getByRole('img', { name: 'Tu foto' }));
    expect(initialOf(container)).not.toBeNull();

    rerender(<UserAvatar name="Ana" photoUrl={otherUrl} alt="Tu foto" />);

    expect(screen.getByRole('img', { name: 'Tu foto' }).getAttribute('src')).toBe(otherUrl);
    expect(initialOf(container)).toBeNull();
  });
});
