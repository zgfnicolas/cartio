import type { Metadata } from 'next';
import type { ReactNode } from 'react';

import { Card } from '@/components/ui/card';
import { privacyContactEmail } from '@/lib/contact';
import { cn } from '@/lib/utils';
import { routes } from '@/lib/routes';
import { pageMetadata } from '@/lib/seo/page-metadata';

// Términos de uso y política de privacidad (plan #72, decisión 11; RNF-09). Página estática e
// indexable: no lee nada de la API. Si cambia lo que la app guarda o con quién lo comparte, se
// actualiza este texto y la fecha.
export const metadata: Metadata = pageMetadata({
  title: 'Términos y privacidad · Cartio',
  description:
    'Qué datos trata Cartio, para qué, con quién los comparte, cómo ejercer tus derechos y las reglas de uso.',
  path: routes.terms,
});

const lastUpdated = { iso: '2026-12-26', label: '26 de diciembre de 2026' };

const sections = [
  { id: 'responsable', title: 'Quién es responsable de tus datos' },
  { id: 'datos', title: 'Qué datos tratamos y para qué' },
  { id: 'navegador', title: 'Cookies y almacenamiento en tu navegador' },
  { id: 'proveedores', title: 'Con quién los compartimos y dónde se guardan' },
  { id: 'derechos', title: 'Tus derechos' },
  { id: 'baja', title: 'Darte de baja' },
  { id: 'uso', title: 'Términos de uso' },
] as const;

type SectionId = (typeof sections)[number]['id'];

const titles = Object.fromEntries(sections.map(({ id, title }) => [id, title])) as Record<
  SectionId,
  string
>;

const linkClass = 'font-semibold text-blue underline underline-offset-4';

function Section({ id, children }: { id: SectionId; children: ReactNode }) {
  const title = titles[id];
  return (
    <section aria-labelledby={`${id}-titulo`} className="flex scroll-mt-6 flex-col gap-3" id={id}>
      <h2 id={`${id}-titulo`} className="font-display text-xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

const listClass = 'flex list-disc flex-col gap-2 pl-6';

export default function TermsPage() {
  return (
    <main className="mx-auto flex max-w-180 flex-col gap-8 px-4 py-12">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-h1 font-extrabold tracking-tight">
          Términos y privacidad
        </h1>
        <p className="text-ink-muted">
          Última actualización: <time dateTime={lastUpdated.iso}>{lastUpdated.label}</time>
        </p>
        <p>
          Al registrarte en Cartio aceptás estos términos y esta política de privacidad. Están
          escritos según la Ley 25.326 de Protección de los Datos Personales.
        </p>
      </header>

      <Card asChild className="gap-2">
        <nav aria-label="Contenido">
          <h2 className="font-display text-lg font-bold">Contenido</h2>
          <ol className="flex list-decimal flex-col pl-6">
            {sections.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className={cn(linkClass, 'inline-flex min-h-11 items-center')}
                >
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
      </Card>

      <Section id="responsable">
        <p>
          Cartio es un proyecto de curso del Equipo Cartio. El equipo es responsable de los datos
          que se cargan en la app. Para cualquier consulta sobre tus datos, escribinos a{' '}
          <strong className="break-all">{privacyContactEmail}</strong>.
        </p>
      </Section>

      <Section id="datos">
        <p>Tratamos solo lo que hace falta para que la app funcione:</p>
        <ul className={listClass}>
          <li>
            <strong>Nombre, email y contraseña</strong>, para identificarte y mantener tu sesión. La
            contraseña se guarda transformada (como hash), nunca tal cual la escribiste.
          </li>
          <li>
            <strong>Tus sesiones</strong>: cuándo ingresaste y lo que tu navegador informa de sí
            mismo (navegador, sistema, versión y, en algunos celulares, el modelo), para que las
            veas y puedas cerrarlas desde tu perfil. Ese dato del navegador se borra si te das de
            baja.
          </li>
          <li>
            <strong>Foto de perfil</strong>, si decidís subir una.
          </li>
          <li>
            <strong>Visitas y Sellos</strong>, para el programa de fidelidad de cada Comercio, y tus{' '}
            <strong>Canjes</strong> de recompensas. El Comercio ve tu nombre de pila y la inicial de
            tu apellido en tus visitas.
          </li>
          <li>
            <strong>Reseñas y sus fotos</strong>, que se publican con tu nombre de pila para que
            otras personas las lean. El texto se guarda como lo escribiste y también en una versión
            anonimizada (ver más abajo): quienes la leen ven la anonimizada.
          </li>
          <li>
            <strong>Favoritos</strong>, para que encuentres rápido tus Comercios.
          </li>
          <li>
            <strong>Consultas al asistente</strong> y el mensaje final, para procesar tu pregunta y
            controlar el límite de uso diario. Se purgan al iniciar otra consulta cuando superan los
            30 días; si no volvés a usar el asistente, pueden quedar guardadas más tiempo.
          </li>
          <li>
            <strong>Memoria del asistente</strong>, solo si la activás desde tu perfil: guarda tus
            preferencias (dieta y restricciones, zona, presupuesto y tipos de Comercio que te gustan
            o no) para filtrar tus búsquedas. Las restricciones de salud son datos sensibles (Ley
            25.326). No guarda tus conversaciones. Apagarla borra todo, también podés borrarlas de a
            una o todas desde el perfil, y se borran si te das de baja.
          </li>
          <li>
            <strong>Dirección IP</strong>, para limitar los intentos repetidos y proteger el
            servicio. Queda en los registros técnicos del servidor por un tiempo limitado, junto con
            datos de tu navegador (como su versión).
          </li>
          <li>
            <strong>Solicitudes para sumar un comercio</strong>: si completás el formulario en
            <code> /sumar-comercio</code>, recibimos los datos del comercio y de contacto (nombre,
            email y teléfono o notas opcionales) por correo electrónico para evaluar y coordinar el
            alta manual, sin guardar esa solicitud en la base de datos ni registrarla en los logs.
          </li>
        </ul>
        <p>
          El texto de tu pregunta y los datos públicos necesarios para responder se envían a{' '}
          <strong>Groq</strong>. No enviamos tu nombre, email ni tus coordenadas. Si usás una
          búsqueda cercana, Groq puede recibir la distancia calculada hasta los Comercios; la API
          usa tu ubicación solo para esa consulta y no la guarda.
        </p>
        <p>
          <strong>Datos personales en lo que escribís.</strong> Antes de enviar tu pregunta al
          asistente y de guardarla, tachamos lo que parece un dato personal: emails, teléfonos, DNI,
          CUIT y CUIL, tarjetas, enlaces, usuarios de redes, direcciones personales y nombres de
          pila. De tu pregunta guardamos solo la versión con esos datos tachados.
        </p>
        <p>
          Con tus reseñas, los comentarios de cada plato y las respuestas de los Comercios hacemos
          lo mismo, pero se guarda lo que se escribió y también una versión anonimizada. Quien
          escribió la reseña ve su texto original, y el equipo de Cartio puede ver el original de
          una reseña denunciada cuando la modera. El público, los Comercios (también cuando escriben
          sus respuestas), el asistente y los proveedores de IA ven solo la versión anonimizada, y
          los registros técnicos no guardan el texto que escribís.
        </p>
        <p>
          Es un esfuerzo razonable, no una garantía: no siempre detectamos un nombre o una
          dirección, así que evitá escribir información que no quieras compartir.
        </p>
        <p>
          <strong>Tu ubicación</strong> se usa solo cuando la activás para ordenar los Comercios por
          cercanía, buscar en el asistente y mostrar distancias, o para validar la visita cuando
          escaneás el QR del Comercio. No la guardamos y nunca viaja en las direcciones (URL) de la
          app.
        </p>
      </Section>

      <Section id="navegador">
        <ul className={listClass}>
          <li>
            Una <strong>cookie de sesión</strong> que solo lee el servidor (HttpOnly). Sirve para
            que no tengas que ingresar cada vez que abrís la app.
          </li>
          <li>
            Una <strong>marca en el almacenamiento local</strong> del navegador que indica que hay
            una sesión abierta. No contiene contraseñas, tokens ni datos tuyos.
          </li>
          <li>
            Los <strong>archivos de la propia app</strong> (estilos, código, la pantalla sin
            conexión), para que cargue más rápido. Nunca tus datos.
          </li>
        </ul>
        <p>No usamos cookies de publicidad ni de seguimiento.</p>
      </Section>

      <Section id="proveedores">
        <p>No vendemos tus datos. Para funcionar, la app usa estos servicios:</p>
        <ul className={listClass}>
          <li>
            <strong>Supabase</strong>: guarda la base de datos y las fotos.
          </li>
          <li>
            <strong>Render</strong>: corre el servidor de la app (la API).
          </li>
          <li>
            <strong>Vercel</strong>: sirve la web.
          </li>
          <li>
            <strong>Groq</strong>: procesa las consultas al asistente.
          </li>
          <li>
            <strong>Mailjet</strong>: manda los mails de tu Usuario (verificación, recuperación de
            contraseña y avisos) y reenvía al equipo administrador las solicitudes enviadas desde
            <code> /sumar-comercio</code>.
          </li>
        </ul>
        <p>
          Estos servicios pueden guardar o procesar los datos fuera de Argentina, así que hay una{' '}
          <strong>transferencia internacional</strong> de datos.
        </p>
      </Section>

      <Section id="derechos">
        <p>Según la Ley 25.326 (artículos 14 a 16), podés pedir:</p>
        <ul className={listClass}>
          <li>
            <strong>Acceso</strong>: saber qué datos tuyos tenemos. Te respondemos dentro de los 10
            días corridos. Es gratis cada seis meses, o antes si acreditás un interés legítimo.
          </li>
          <li>
            <strong>Rectificación</strong>: corregir un dato equivocado. Tu nombre y tu foto los
            podés cambiar vos desde tu perfil.
          </li>
          <li>
            <strong>Supresión</strong>: que borremos tus datos.
          </li>
        </ul>
        <p>
          Para pedirlo, escribinos a <strong className="break-all">{privacyContactEmail}</strong>{' '}
          desde el email con el que te registraste. La rectificación y la supresión las resolvemos
          dentro de los 5 días hábiles.
        </p>
        <p>
          La{' '}
          <a href="https://www.argentina.gob.ar/aaip" className={linkClass}>
            Agencia de Acceso a la Información Pública (AAIP)
          </a>{' '}
          es la autoridad de control de la Ley 25.326: atiende las denuncias y los reclamos de
          quienes crean que no se respetaron sus derechos.
        </p>
      </Section>

      <Section id="baja">
        <p>
          Podés darte de baja cuando quieras desde tu perfil, confirmando con tu contraseña. Es{' '}
          <strong>irreversible</strong>:
        </p>
        <ul className={listClass}>
          <li>
            se cierran tus sesiones, se reemplazan tu nombre y tu email por datos anónimos, tu
            contraseña deja de servir y se borra tu foto de perfil;
          </li>
          <li>
            perdés tus Sellos, se borran tus Favoritos, tus consultas al asistente y sus
            preferencias guardadas, y se cancelan tus Canjes pendientes;
          </li>
          <li>si trabajás en un Comercio, dejás de ser parte de su equipo;</li>
          <li>
            elegís qué pasa con tus Reseñas: se conservan firmadas como «Usuario dado de baja» o se
            borran junto con sus fotos.
          </li>
        </ul>
        <p>
          Se conservan tus visitas y el historial de tus Canjes, sin tu nombre ni tu email, porque
          son parte del historial de cada Comercio. Si conservás las Reseñas, siguen publicadas con
          los datos personales tachados cuando los detectamos, pero no es una garantía: revisá que
          el texto no tenga datos personales.
        </p>
        <p>
          Si sos dueño de un Comercio, antes de darte de baja el equipo de Cartio tiene que
          transferirlo a otra persona.
        </p>
      </Section>

      <Section id="uso">
        <ul className={listClass}>
          <li>
            Solo podés reseñar un Comercio si tenés una visita registrada en él (escaneando su QR o
            mostrando el tuyo en la caja) que no fue anulada. Las Reseñas tienen que ser sobre tu
            experiencia.
          </li>
          <li>
            Cualquier cliente, empleado o dueño con el email verificado puede denunciar una Reseña.
            El equipo de Cartio la revisa y puede ocultarla.
          </li>
          <li>
            Cartio es un proyecto de curso: el servicio se ofrece como está, sin garantía de que
            esté siempre disponible ni de que los datos de los Comercios estén al día. Este texto lo
            escribió el equipo y no es asesoramiento legal.
          </li>
        </ul>
      </Section>
    </main>
  );
}
