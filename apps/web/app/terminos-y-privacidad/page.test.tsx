import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { privacyContactEmail } from '@/lib/contact';

import { expectNoAxeViolations } from '../../test/axe';
import TermsPage, { metadata } from './page';

const sectionTitles = [
  'Quién es responsable de tus datos',
  'Qué datos tratamos y para qué',
  'Cookies y almacenamiento en tu navegador',
  'Con quién los compartimos y dónde se guardan',
  'Tus derechos',
  'Darte de baja',
  'Términos de uso',
];

// Protege lo que exige RNF-09 (Ley 25.326): si alguien recorta la página, falla.
describe('/terminos-y-privacidad', { timeout: 15_000 }, () => {
  it('rnf09 tiene las siete secciones, con un índice que lleva a cada una', () => {
    render(<TermsPage />);

    screen.getByRole('heading', { level: 1, name: 'Términos y privacidad' });
    const headings = screen
      .getAllByRole('heading', { level: 2 })
      .map((heading) => heading.textContent);
    expect(headings).toEqual(['Contenido', ...sectionTitles]);

    const index = screen.getByRole('navigation', { name: 'Contenido' });
    for (const title of sectionTitles) {
      const target = within(index).getByRole('link', { name: title }).getAttribute('href') ?? '';
      expect(screen.getByRole('region', { name: title }).id).toBe(target.slice(1));
    }
  });

  it('rnf09 nombra a los cinco proveedores, la transferencia internacional y la AAIP', () => {
    render(<TermsPage />);

    const providers = screen.getByRole('region', {
      name: 'Con quién los compartimos y dónde se guardan',
    });
    for (const provider of ['Supabase', 'Render', 'Vercel', 'Groq', 'Mailjet']) {
      within(providers).getByText(provider);
    }
    within(providers).getByText('transferencia internacional');

    const rights = screen.getByRole('region', { name: 'Tus derechos' });
    expect(
      within(rights)
        .getByRole('link', { name: /Agencia de Acceso a la Información Pública/ })
        .getAttribute('href'),
    ).toBe('https://www.argentina.gob.ar/aaip');
    for (const right of ['Acceso', 'Rectificación', 'Supresión']) within(rights).getByText(right);
    within(rights).getByText(privacyContactEmail);
  });

  it('rnf09 explica el uso de ubicación, las consultas al asistente y su purga', () => {
    render(<TermsPage />);

    const data = screen.getByRole('region', { name: 'Qué datos tratamos y para qué' });
    within(data).getByText(/No la guardamos y nunca viaja en las direcciones \(URL\)/);
    within(data).getByText(/Se purgan al iniciar otra consulta cuando superan los 30 días/);
    within(data).getByText(
      /El texto de tu pregunta y los datos públicos necesarios para responder se envían a/,
    );
    within(data).getByText(/No enviamos tu nombre, email ni tus coordenadas/);
    within(data).getByText(/Groq puede recibir la distancia calculada hasta los Comercios/);
  });

  it('rn42 explica qué se tacha, quién ve cada versión y que no es una garantía', () => {
    render(<TermsPage />);

    const data = screen.getByRole('region', { name: 'Qué datos tratamos y para qué' });
    within(data).getByText(/Antes de enviar tu pregunta al asistente y de guardarla, tachamos/);
    within(data).getByText(/De tu pregunta guardamos solo la versión con esos datos tachados/);
    within(data).getByText(/se guarda lo que se escribió y también una versión anonimizada/);
    within(data).getByText(/Quien escribió la reseña ve su texto original/);
    within(data).getByText(/el original de una reseña denunciada cuando la modera/);
    within(data).getByText(/los Comercios \(también cuando escriben sus respuestas\)/);
    within(data).getByText(/los registros técnicos no guardan el texto que escribís/);
    within(data).getByText(/Es un esfuerzo razonable, no una garantía/);
    expect(within(data).queryByText(/No detectamos automáticamente/)).toBeNull();
  });

  it('rn23 explica la baja, la elección sobre las reseñas, lo que se conserva y el caso del dueño', () => {
    render(<TermsPage />);

    const deletion = screen.getByRole('region', { name: 'Darte de baja' });
    within(deletion).getByText('irreversible');
    within(deletion).getByText(/se borra tu foto de perfil/);
    within(deletion).getByText(/perdés tus Sellos/);
    within(deletion).getByText(/dejás de ser parte de su equipo/);
    within(deletion).getByText(/«Usuario dado de baja» o se borran/);
    within(deletion).getByText(/Se conservan tus visitas y el historial de tus Canjes/);
    within(deletion).getByText(/con los datos personales tachados cuando los detectamos/);
    within(deletion).getByText(/pero no es una garantía/);
    within(deletion).getByText(/Si sos dueño de un Comercio/);
  });

  it('rn01 rn10 rn16 dice cómo se habilita una reseña y quién puede denunciarla', () => {
    render(<TermsPage />);

    const terms = screen.getByRole('region', { name: 'Términos de uso' });
    within(terms).getByText(
      /escaneando su QR o\s+mostrando el tuyo en la caja\) que no fue anulada/,
    );
    within(terms).getByText(/Cualquier cliente, empleado o dueño con el email verificado/);
  });

  it('muestra la fecha de actualización y tiene su metadata, indexable', () => {
    render(<TermsPage />);

    expect(screen.getByText('21 de diciembre de 2026').getAttribute('datetime')).toBe('2026-12-21');
    expect(metadata.title).toBe('Términos y privacidad · Cartio');
    // Decisión 11 del plan: a diferencia de /verificar-email, esta página se indexa.
    expect(metadata.robots).toBeUndefined();
  });

  it('no tiene violaciones de accesibilidad', async () => {
    const { container } = render(<TermsPage />);

    await expectNoAxeViolations(container);
  });
});
