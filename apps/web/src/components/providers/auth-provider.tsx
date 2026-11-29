'use client';

import {
  onAuthStateChanged,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { Alert } from '@/components/ui/feedback';
import { readClientEnv } from '@/lib/env';
import { DomainError } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';

/** Analista autenticado no backoffice. */
export interface Analyst {
  uid: string;
  /** Identificação gravada na auditoria. */
  label: string;
  isDemo: boolean;
}

type AuthState =
  | { status: 'loading'; analyst: null }
  | { status: 'authenticated'; analyst: Analyst }
  | { status: 'unauthenticated'; analyst: null };

interface AuthContextValue {
  state: AuthState;
  demoAccessEnabled: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signInDemo: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const DEMO_LABEL = 'Acesso Demo';

/**
 * Apenas usuários com custom claim `role: "analyst"` ou a sessão anônima de demo
 * acessam o backoffice. A autorização real é garantida pelas regras do Firestore.
 */
async function resolveAnalyst(user: User): Promise<Analyst | null> {
  if (user.isAnonymous) return { uid: user.uid, label: DEMO_LABEL, isDemo: true };
  const token = await user.getIdTokenResult();
  if (token.claims.role !== 'analyst') return null;
  return { uid: user.uid, label: user.email ?? user.uid, isDemo: false };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const config = useMemo(() => readClientEnv(), []);
  const [state, setState] = useState<AuthState>({ status: 'loading', analyst: null });

  useEffect(() => {
    if (!config.ok) return;
    const { auth } = getFirebase();
    return onAuthStateChanged(auth, (user) => {
      if (!user) {
        setState({ status: 'unauthenticated', analyst: null });
        return;
      }
      resolveAnalyst(user)
        .then(async (analyst) => {
          if (analyst) {
            setState({ status: 'authenticated', analyst });
          } else {
            await firebaseSignOut(auth);
          }
        })
        .catch(() => setState({ status: 'unauthenticated', analyst: null }));
    });
  }, [config.ok]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { auth } = getFirebase();
    const credential = await signInWithEmailAndPassword(auth, email, password);
    if (!(await resolveAnalyst(credential.user))) {
      await firebaseSignOut(auth);
      throw new DomainError('Este usuário não tem perfil de analista no backoffice.');
    }
  }, []);

  const signInDemo = useCallback(async () => {
    await signInAnonymously(getFirebase().auth);
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(getFirebase().auth);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      demoAccessEnabled: config.ok && config.env.demoAccessEnabled,
      signIn,
      signInDemo,
      signOut,
    }),
    [state, config, signIn, signInDemo, signOut],
  );

  if (!config.ok) {
    return (
      <main className="mx-auto flex min-h-screen max-w-lg items-center px-4">
        <Alert variant="destructive" title="Firebase não configurado">
          Defina as variáveis abaixo em <code>apps/web/.env.local</code> (veja{' '}
          <code>.env.example</code>): {config.missing.join(', ')}.
        </Alert>
      </main>
    );
  }

  return <AuthContext value={value}>{children}</AuthContext>;
}

export function useAuth(): AuthContextValue {
  const context = use(AuthContext);
  if (!context) throw new Error('useAuth deve ser usado dentro de <AuthProvider>');
  return context;
}

/** Atalho para páginas protegidas: o layout garante que há um analista autenticado. */
export function useAnalyst(): Analyst {
  const { state } = useAuth();
  if (state.status !== 'authenticated') {
    throw new Error('useAnalyst requer sessão autenticada');
  }
  return state.analyst;
}
