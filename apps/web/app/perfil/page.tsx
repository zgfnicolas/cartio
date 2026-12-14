import type { Metadata } from 'next';

import { ProfileScreen } from '@/components/profile/profile-screen';

export const metadata: Metadata = {
  title: 'Tu perfil · Cartio',
  description: 'Tu nombre y tu foto en Cartio.',
  // Una pantalla con sesión: no tiene nada que indexar.
  robots: { index: false },
};

export default function ProfilePage() {
  return <ProfileScreen />;
}
