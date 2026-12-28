import type { CSSProperties } from 'react';

type FloatStyle = CSSProperties & {
  '--kitchen-rotate'?: string;
  '--kitchen-duration'?: string;
  '--kitchen-delay'?: string;
};

/**
 * Capa decorativa de ilustraciones line-art de cocina para la mitad naranja del hero.
 * Permanece oculta al lector de pantalla y con opacidad sutil para preservar el contraste del texto.
 */
export function HeroKitchenBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden text-ink select-none"
    >
      {/* Campana de cocina (cloche) arriba a la derecha */}
      <svg
        viewBox="0 0 88 72"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={
          {
            '--kitchen-rotate': '10deg',
            '--kitchen-duration': '15s',
            '--kitchen-delay': '0s',
          } as FloatStyle
        }
        className="cartio-kitchen-float absolute top-5 right-4 w-20 opacity-[0.14] sm:w-28 lg:top-8 lg:right-8 lg:w-32"
      >
        <circle cx="44" cy="14" r="5" />
        <path d="M16 48a28 28 0 0 1 56 0" />
        <path d="M8 48h72" />
        <path d="M14 57h60" />
        <path d="M30 30c3-4 8-6 14-6" />
      </svg>

      {/* Empanada con repulgue arriba a la izquierda */}
      <svg
        viewBox="0 0 96 64"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={
          {
            '--kitchen-rotate': '-12deg',
            '--kitchen-duration': '13s',
            '--kitchen-delay': '-3s',
          } as FloatStyle
        }
        className="cartio-kitchen-float-alt absolute top-4 -left-4 hidden w-24 opacity-[0.12] sm:block lg:top-7 lg:left-5 lg:w-28"
      >
        <path d="M12 44c0-20 16-32 36-32s36 12 36 32c0 5-4 8-9 8H21c-5 0-9-3-9-8Z" />
        <path d="M18 40c6 4 12-4 18 0s12-4 18 0 12-4 18 0 6-2 8-4" />
        <path d="M24 19l4 6M36 13l2 7M50 12l-1 7M63 15l-3 6M74 23l-5 4" />
      </svg>

      {/* Taza de café humeante abajo a la izquierda */}
      <svg
        viewBox="0 0 84 84"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={
          {
            '--kitchen-rotate': '-8deg',
            '--kitchen-duration': '16s',
            '--kitchen-delay': '-5s',
          } as FloatStyle
        }
        className="cartio-kitchen-float absolute bottom-4 left-3 w-18 opacity-[0.13] sm:w-22 lg:bottom-8 lg:left-8 lg:w-26"
      >
        <path d="M26 20c0-6 6-6 6-12" />
        <path d="M39 20c0-6 6-6 6-12" />
        <path d="M52 20c0-6 6-6 6-12" />
        <path d="M16 32h44v22a16 16 0 0 1-16 16H32a16 16 0 0 1-16-16V32Z" />
        <path d="M60 36h6a9 9 0 0 1 0 18h-6" />
        <path d="M12 75h52" />
      </svg>

      {/* Sartén / cubiertos a la derecha media */}
      <svg
        viewBox="0 0 96 64"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={
          {
            '--kitchen-rotate': '-14deg',
            '--kitchen-duration': '14s',
            '--kitchen-delay': '-2s',
          } as FloatStyle
        }
        className="cartio-kitchen-float-alt absolute top-[46%] right-2 hidden w-24 opacity-[0.12] md:block lg:right-6 lg:w-28"
      >
        <circle cx="34" cy="34" r="21" />
        <circle cx="34" cy="34" r="14" strokeDasharray="5 5" />
        <path d="M55 28h32a4 4 0 0 1 0 8H55" />
        <circle cx="81" cy="32" r="1.8" fill="currentColor" />
      </svg>

      {/* Sello artesanal de fidelidad abajo a la derecha */}
      <svg
        viewBox="0 0 76 76"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={
          {
            '--kitchen-rotate': '12deg',
            '--kitchen-duration': '12s',
            '--kitchen-delay': '-7s',
          } as FloatStyle
        }
        className="cartio-kitchen-float absolute right-6 bottom-3 w-16 opacity-[0.14] sm:w-20 lg:right-14 lg:bottom-8 lg:w-24"
      >
        <path d="M38 11c6.6 0 11 4.4 11 10 0 4.8-3 8-5.5 11.5-2 2.8-2.5 5.5-2.5 8.5h-6c0-3-.5-5.7-2.5-8.5C30 29 27 25.8 27 21c0-5.6 4.4-10 11-10Z" />
        <rect x="14" y="42" width="48" height="14" rx="5" />
        <path d="M18 63h40" />
      </svg>

      {/* Tenedor y cuchillo sutiles en borde inferior central */}
      <svg
        viewBox="0 0 72 72"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        style={
          {
            '--kitchen-rotate': '16deg',
            '--kitchen-duration': '15s',
            '--kitchen-delay': '-4s',
          } as FloatStyle
        }
        className="cartio-kitchen-float-alt absolute bottom-2 left-[42%] hidden w-16 opacity-[0.11] lg:block"
      >
        <path d="M22 10v16a8 8 0 0 0 16 0V10" />
        <path d="M30 10v52" />
        <path d="M52 10c7 8 7 22 0 30v22" />
        <path d="M52 10v30" />
      </svg>
    </div>
  );
}
