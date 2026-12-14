import type { Metadata } from 'next';

import { RequireSession } from '@/components/auth/require-session';
import { AssistantScreen } from '@/components/assistant/assistant-screen';

export const metadata: Metadata = {
  title: 'Asistente · Cartio',
  robots: { index: false },
};

export default function AssistantPage() {
  return (
    <RequireSession>
      <AssistantScreen />
    </RequireSession>
  );
}
