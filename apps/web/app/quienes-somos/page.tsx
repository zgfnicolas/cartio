import { ChevronDown, QrCode, ShieldCheck, Sparkles, UtensilsCrossed } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

import { Button } from '@/components/ui/button';
import { JsonLd } from '@/components/seo/json-ld';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { privacyContactEmail } from '@/lib/contact';
import { routes } from '@/lib/routes';
import { faqJsonLd } from '@/lib/seo/json-ld';
import { pageMetadata } from '@/lib/seo/page-metadata';

export const metadata: Metadata = pageMetadata({
  title: 'Quiénes somos · Cartio',
  description:
    'Conocé qué es Cartio, cómo garantizamos reseñas verificadas y sellos seguros, y las preguntas frecuentes.',
  path: routes.about,
});

const PRINCIPLES = [
  {
    id: 'menus',
    icon: UtensilsCrossed,
    title: 'Menús y precios reales',
    description:
      'Cada comercio actualiza su propia carta, precios, categorías, etiquetas alimentarias y horarios de atención sin intermediarios.',
  },
  {
    id: 'stamps',
    icon: QrCode,
    title: 'Sellos validados por servidor',
    description:
      'Los tokens QR vencen en 60 segundos y sirven una sola vez. Nunca dependen del celular del cliente: se permite 1 sello por día por comercio.',
  },
  {
    id: 'reviews',
    icon: ShieldCheck,
    title: 'Reseñas solo de visitas reales',
    description:
      'Para opinar hay que haber registrado una visita válida en el comercio. Además anonimizamos posibles datos personales antes de publicar.',
  },
  {
    id: 'ai',
    icon: Sparkles,
    title: 'Asistente de IA sin inventos',
    description:
      'Las recomendaciones salen únicamente de comercios, platos y reseñas reales cargados en la plataforma.',
  },
] as const;

const FAQS = [
  {
    question: '¿Necesito instalar una aplicación para juntar sellos?',
    answer:
      'No. Cartio funciona directo desde el navegador de tu celular o computadora y también se puede agregar a la pantalla de inicio como PWA.',
  },
  {
    question: '¿Cuántos sellos puedo sumar por día?',
    answer:
      'Podés sumar 1 sello por día calendario de Argentina en cada comercio. Si visitás distintos comercios en el mismo día, sumás uno en cada uno.',
  },
  {
    question: '¿Cómo canjeo una recompensa cuando completo el cartón?',
    answer:
      'Desde «Mis sellos» generás un código de canje de 6 dígitos de un solo uso y lo decís en caja. El empleado lo ingresa en el momento y entrega tu recompensa.',
  },
  {
    question: '¿Cualquiera puede dejar una reseña en un comercio?',
    answer:
      'No. Solo las personas con una visita registrada en ese comercio pueden calificarlo y opinar, una reseña por visita.',
  },
  {
    question: '¿Cómo sumo mi comercio gastronómico?',
    answer:
      'Completá el formulario en «Sumá tu comercio» con los datos de tu comercio y de contacto. Te escribimos para coordinar el alta y activar tu panel y Modo caja.',
  },
] as const;

export default function AboutPage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-10 px-4 py-12">
      <JsonLd data={faqJsonLd(FAQS)} />
      <PageHeader
        headingLevel={1}
        title="Quiénes somos"
        description="Acercamos a las personas con los comercios gastronómicos de su barrio mediante menús transparentes, sellos con QR en una sola cuenta y reseñas verificadas."
      />

      <section aria-labelledby="nuestra-idea" className="flex flex-col gap-4">
        <h2 id="nuestra-idea" className="font-display text-2xl font-extrabold text-ink">
          Qué problema resolvemos
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="gap-2">
            <h3 className="font-display text-lg font-extrabold text-ink">
              Para quienes salen a comer
            </h3>
            <p className="text-sm text-ink-muted">
              Centralizamos menús actualizados, etiquetas alimentarias, horarios abiertos ahora y
              cartones de fidelidad digitales en un solo lugar, sin llenar la billetera de papeles
              ni instalar una app distinta para cada comercio.
            </p>
          </Card>
          <Card className="gap-2">
            <h3 className="font-display text-lg font-extrabold text-ink">
              Para los comercios de barrio
            </h3>
            <p className="text-sm text-ink-muted">
              Les damos un panel simple para mantener su carta, premiar a sus clientes frecuentes,
              validar sellos y canjes en segundos con Modo caja y entender su negocio con métricas
              reales y reportes descargables.
            </p>
          </Card>
        </div>
      </section>

      <section aria-labelledby="principios" className="flex flex-col gap-4">
        <h2 id="principios" className="font-display text-2xl font-extrabold text-ink">
          Cómo cuidamos la experiencia
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PRINCIPLES.map(({ id, icon: Icon, title, description }) => (
            <Card key={id} className="gap-2.5">
              <span className="inline-flex size-10 items-center justify-center rounded-md border-2 border-ink bg-lime text-ink shadow-sm">
                <Icon aria-hidden="true" className="size-5" />
              </span>
              <h3 className="font-display text-lg font-extrabold text-ink">{title}</h3>
              <p className="text-sm text-ink-muted">{description}</p>
            </Card>
          ))}
        </div>
      </section>

      <section
        id="preguntas-frecuentes"
        aria-labelledby="faq-heading"
        className="flex scroll-mt-24 flex-col gap-4"
      >
        <h2 id="faq-heading" className="font-display text-2xl font-extrabold text-ink">
          Preguntas frecuentes
        </h2>
        <div className="flex flex-col gap-3">
          {FAQS.map((faq) => (
            <details
              key={faq.question}
              className="group rounded-lg border-2 border-ink bg-paper p-4 shadow-sm"
            >
              <summary className="flex min-h-11 list-none items-center justify-between gap-3 font-display text-base font-extrabold text-ink">
                <span>{faq.question}</span>
                <ChevronDown
                  aria-hidden="true"
                  className="size-5 shrink-0 transition-transform duration-150 group-open:rotate-180"
                />
              </summary>
              <p className="pt-2 text-sm text-ink-muted">{faq.answer}</p>
            </details>
          ))}
        </div>
      </section>

      <Card className="flex-col items-start justify-between gap-4 bg-ink text-cream sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-xl font-extrabold text-cream">
            ¿Tenés alguna consulta?
          </h2>
          <p className="text-sm text-cream/85">
            Escribinos a{' '}
            <a
              href={`mailto:${privacyContactEmail}`}
              className="font-semibold break-all text-lime underline underline-offset-4 hover:text-orange"
            >
              {privacyContactEmail}
            </a>{' '}
            o conocé cómo sumar tu comercio.
          </p>
        </div>
        <Button asChild className="shrink-0">
          <Link href={routes.merchantOnboarding}>Sumá tu comercio</Link>
        </Button>
      </Card>
    </main>
  );
}
