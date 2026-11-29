import type { UserAccount } from '@nexpay/shared';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import { toUserMessage } from '@/lib/errors';
import { getFirebase } from '@/lib/firebase';
import { createAccount, type SignUpData } from '@/services/accounts';
import { COLLECTIONS, parseUser } from '@/services/collections';

export type AccountState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ready'; account: UserAccount }
  | { status: 'error'; message: string };

export type SessionState =
  | { status: 'initializing' }
  | { status: 'signedOut' }
  | { status: 'signedIn'; user: User; account: AccountState };

interface SessionContextValue {
  session: SessionState;
  /** Verdadeiro enquanto o cadastro grava a conta: mantém o fluxo de cadastro na tela. */
  registering: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  register: (data: SignUpData) => Promise<void>;
  signOut: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

/** Sessão do Firebase Auth + documento `users/{uid}` em tempo real. */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  // Estado da conta indexado pelo uid: ao trocar de usuário, volta a "carregando"
  // sem precisar de setState síncrono no efeito.
  const [accountEntry, setAccountEntry] = useState<{ uid: string; state: AccountState } | null>(
    null,
  );
  const [registering, setRegistering] = useState(false);

  useEffect(() => onAuthStateChanged(getFirebase().auth, setUser), []);

  useEffect(() => {
    if (!user) return;
    const { uid } = user;
    return onSnapshot(
      doc(getFirebase().db, COLLECTIONS.users, uid),
      (snapshot) => {
        if (!snapshot.exists()) {
          setAccountEntry({ uid, state: { status: 'missing' } });
          return;
        }
        const parsed = parseUser(snapshot);
        setAccountEntry({
          uid,
          state: parsed
            ? { status: 'ready', account: parsed }
            : { status: 'error', message: 'Os dados da sua conta estão inconsistentes.' },
        });
      },
      (error) =>
        setAccountEntry({ uid, state: { status: 'error', message: toUserMessage(error) } }),
    );
  }, [user]);

  const signIn = useCallback(async (email: string, password: string) => {
    await signInWithEmailAndPassword(getFirebase().auth, email, password);
  }, []);

  const register = useCallback(async (data: SignUpData) => {
    setRegistering(true);
    try {
      const { auth, db } = getFirebase();
      await createAccount(auth, db, data);
    } finally {
      setRegistering(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    await firebaseSignOut(getFirebase().auth);
  }, []);

  const session = useMemo<SessionState>(() => {
    if (user === undefined) return { status: 'initializing' };
    if (user === null) return { status: 'signedOut' };
    const account: AccountState =
      accountEntry?.uid === user.uid ? accountEntry.state : { status: 'loading' };
    return { status: 'signedIn', user, account };
  }, [user, accountEntry]);

  const value = useMemo<SessionContextValue>(
    () => ({ session, registering, signIn, register, signOut }),
    [session, registering, signIn, register, signOut],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionContextValue {
  const context = use(SessionContext);
  if (!context) throw new Error('useSession deve ser usado dentro de <SessionProvider>');
  return context;
}

/** Conta do titular para telas protegidas: o layout raiz garante que ela existe. */
export function useAccount(): UserAccount {
  const { session } = useSession();
  if (session.status !== 'signedIn' || session.account.status !== 'ready') {
    throw new Error('useAccount requer uma conta carregada');
  }
  return session.account.account;
}
