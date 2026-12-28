'use client';

import type { DemoRole } from '@cartio/shared';
import { useMutation } from '@tanstack/react-query';
import { QrCode, Store, User, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useSession } from '@/lib/auth/session-provider';
import { isDemoModeEnabled } from '@/lib/demo-mode';
import { routes } from '@/lib/routes';

import { FormAlert } from './form-alert';

type DemoRoleOption = {
  role: DemoRole;
  title: string;
  description: string;
  actionLabel: string;
  variant: 'default' | 'secondary';
  destination: string;
  iconBg: string;
  Icon: LucideIcon;
};

const demoRoleOptions: readonly DemoRoleOption[] = [
  {
    role: 'customer',
    title: 'Cliente',
    description:
      'Explorá comercios y menús, sumá sellos, canjeá recompensas, dejá reseñas y usá el asistente de IA.',
    actionLabel: 'Entrar como cliente',
    variant: 'default',
    destination: routes.home,
    iconBg: 'bg-orange-soft',
    Icon: User,
  },
  {
    role: 'owner',
    title: 'Dueño de comercio',
    description:
      'Administrá la ficha del comercio, el menú, los horarios, el programa de sellos, el equipo y las métricas.',
    actionLabel: 'Entrar como dueño',
    variant: 'secondary',
    destination: routes.ownerPanel,
    iconBg: 'bg-blue-soft',
    Icon: Store,
  },
  {
    role: 'staff',
    title: 'Empleado (Modo caja)',
    description:
      'Operá en mostrador con el QR rotativo del comercio, el lector de QR de clientes y la entrega de canjes.',
    actionLabel: 'Entrar como empleado',
    variant: 'secondary',
    destination: routes.cashier,
    iconBg: 'bg-sunken',
    Icon: QrCode,
  },
];

/**
 * Pantalla `/demo` (#290): permite entrar en un clic con una de las 3 cuentas fijas del seed sin
 * exponer contraseñas. Si `NEXT_PUBLIC_DEMO_MODE` no es `true`, bloquea el acceso y guía al ingreso.
 */
export function DemoLoginScreen() {
  const { demoLogin } = useSession();
  const router = useRouter();
  const [activeRole, setActiveRole] = useState<DemoRole | null>(null);
  const mutation = useMutation({
    mutationFn: async (option: DemoRoleOption) => {
      await demoLogin({ role: option.role });
      return option.destination;
    },
    onSuccess: (destination) => {
      router.replace(destination);
    },
    onSettled: () => {
      setActiveRole(null);
    },
  });

  if (!isDemoModeEnabled()) {
    return (
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-h1 font-extrabold tracking-tight text-balance">
            Modo demo no disponible
          </h1>
          <p className="text-ink-muted">
            El acceso rápido de demo está desactivado en este entorno. Podés entrar con tu cuenta o
            recorrer los comercios sin registrarte.
          </p>
        </div>

        <Card>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button asChild className="flex-1">
              <Link href={routes.login}>Iniciar sesión</Link>
            </Button>
            <Button asChild variant="secondary" className="flex-1">
              <Link href={routes.home}>Ver comercios</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-h1 font-extrabold tracking-tight text-balance">
          Probá Cartio en un clic
        </h1>
        <p className="text-ink-muted">
          Elegí un rol para recorrer la app con cuentas de ejemplo del seed. Podés volver acá y
          cambiar de rol en cualquier momento.
        </p>
      </div>

      <FormAlert error={mutation.error} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {demoRoleOptions.map((option) => {
          const isLoadingThis = mutation.isPending && activeRole === option.role;
          const isDisabledOther = mutation.isPending && activeRole !== option.role;
          const { Icon } = option;

          return (
            <Card
              key={option.role}
              className="justify-between motion-safe:transition-[transform,box-shadow] motion-safe:duration-120 hover:-translate-y-0.5 hover:shadow-lg"
            >
              <CardHeader className="gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={`inline-flex size-10 shrink-0 items-center justify-center rounded-sm border-2 border-ink text-ink ${option.iconBg}`}
                  >
                    <Icon className="size-5" />
                  </span>
                  <CardTitle as="h2">{option.title}</CardTitle>
                </div>
                <CardDescription>{option.description}</CardDescription>
              </CardHeader>

              <Button
                type="button"
                variant={option.variant}
                loading={isLoadingThis}
                disabled={isDisabledOther}
                onClick={() => {
                  setActiveRole(option.role);
                  mutation.mutate(option);
                }}
                className="w-full"
              >
                {option.actionLabel}
              </Button>
            </Card>
          );
        })}
      </div>

      <p className="text-ink-muted">
        El panel de administración no está en el acceso rápido: modera comercios y reseñas de todos.
        Para verlo,{' '}
        <Link href={routes.login} className="font-semibold text-blue underline underline-offset-4">
          ingresá con la cuenta de admin
        </Link>
        .
      </p>
    </div>
  );
}
