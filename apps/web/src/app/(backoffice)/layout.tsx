'use client';

import { useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';

import { AppShell } from '@/components/app-shell';
import { useAuth } from '@/components/providers/auth-provider';
import { Spinner } from '@/components/ui/feedback';

/**
 * Guarda de rota do backoffice. É uma proteção de UX: a autorização efetiva
 * dos dados é aplicada pelas regras do Firestore.
 */
export default function BackofficeLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { state } = useAuth();

  useEffect(() => {
    if (state.status === 'unauthenticated') router.replace('/login');
  }, [state.status, router]);

  if (state.status !== 'authenticated') {
    return (
      <div className="flex min-h-screen items-center justify-center text-muted-foreground">
        <Spinner label="Verificando sessão" />
      </div>
    );
  }

  return <AppShell analyst={state.analyst}>{children}</AppShell>;
}
