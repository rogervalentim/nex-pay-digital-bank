import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { Text } from 'react-native';

import { SessionProvider, useAccount, useSession } from '@/components/providers/session-provider';
import type { SignUpData } from '@/services/accounts';
import { fakeSnapshot } from '@/test/fake-firestore';
import { approvedAccount } from '@/test/fixtures';

type AuthListener = (user: { uid: string; email: string } | null) => void;
type SnapshotListener = (snap: ReturnType<typeof fakeSnapshot>) => void;

const mockAuth = {
  listener: null as AuthListener | null,
  unsubscribe: jest.fn(),
  signIn: jest.fn<(auth: unknown, email: string, password: string) => Promise<void>>(),
  signOut: jest.fn<(auth: unknown) => Promise<void>>(),
};
const mockDocs = {
  onNext: null as SnapshotListener | null,
  onError: null as ((error: unknown) => void) | null,
  paths: [] as string[],
  unsubscribe: jest.fn(),
};
const mockCreateAccount =
  jest.fn<(auth: unknown, db: unknown, data: SignUpData) => Promise<string>>();

jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ auth: 'auth', db: 'db' }) }));
jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, listener: AuthListener) => {
    mockAuth.listener = listener;
    return mockAuth.unsubscribe;
  },
  signInWithEmailAndPassword: (auth: unknown, email: string, password: string) =>
    mockAuth.signIn(auth, email, password),
  signOut: (auth: unknown) => mockAuth.signOut(auth),
}));
jest.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  onSnapshot: (
    ref: { path: string },
    onNext: SnapshotListener,
    onError: (error: unknown) => void,
  ) => {
    mockDocs.paths.push(ref.path);
    mockDocs.onNext = onNext;
    mockDocs.onError = onError;
    return mockDocs.unsubscribe;
  },
}));
jest.mock('@/services/accounts', () => ({
  createAccount: (auth: unknown, db: unknown, data: SignUpData) =>
    mockCreateAccount(auth, db, data),
}));

const wrapper = ({ children }: { children: ReactNode }) => (
  <SessionProvider>{children}</SessionProvider>
);
const { uid: _uid, ...accountData } = approvedAccount;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.listener = null;
  mockDocs.onNext = null;
  mockDocs.paths = [];
  mockAuth.signIn.mockResolvedValue();
  mockAuth.signOut.mockResolvedValue();
});

async function emitUser(user: { uid: string; email: string } | null) {
  await act(async () => {
    mockAuth.listener?.(user);
    await Promise.resolve();
  });
}

describe('SessionProvider', () => {
  it('passa de inicializando para sem sessão', async () => {
    const { result } = await renderHook(() => useSession(), { wrapper });
    expect(result.current.session).toEqual({ status: 'initializing' });
    await emitUser(null);
    expect(result.current.session).toEqual({ status: 'signedOut' });
  });

  it('observa o documento da conta em tempo real', async () => {
    const { result } = await renderHook(() => useSession(), { wrapper });
    const user = { uid: 'user-123', email: 'maria@example.com' };
    await emitUser(user);

    expect(mockDocs.paths).toEqual(['users/user-123']);
    expect(result.current.session).toEqual({
      status: 'signedIn',
      user,
      account: { status: 'loading' },
    });

    await act(async () => {
      mockDocs.onNext?.(fakeSnapshot('users/user-123', undefined));
      await Promise.resolve();
    });
    expect(result.current.session).toMatchObject({ account: { status: 'missing' } });

    await act(async () => {
      mockDocs.onNext?.(fakeSnapshot('users/user-123', accountData));
      await Promise.resolve();
    });
    expect(result.current.session).toMatchObject({
      account: { status: 'ready', account: approvedAccount },
    });
  });

  it('informa documento inconsistente e erro do listener', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { result } = await renderHook(() => useSession(), { wrapper });
    await emitUser({ uid: 'user-123', email: 'maria@example.com' });

    await act(async () => {
      mockDocs.onNext?.(fakeSnapshot('users/user-123', { balance: 'x' }));
      await Promise.resolve();
    });
    expect(result.current.session).toMatchObject({
      account: { status: 'error', message: 'Os dados da sua conta estão inconsistentes.' },
    });

    await act(async () => {
      mockDocs.onError?.({ code: 'permission-denied' });
      await Promise.resolve();
    });
    expect(result.current.session).toMatchObject({
      account: { status: 'error', message: 'Operação não permitida para sua conta.' },
    });
  });

  it('volta a carregar ao trocar de usuário e cancela o listener anterior', async () => {
    const { result } = await renderHook(() => useSession(), { wrapper });
    await emitUser({ uid: 'user-123', email: 'a@example.com' });
    await act(async () => {
      mockDocs.onNext?.(fakeSnapshot('users/user-123', accountData));
      await Promise.resolve();
    });
    await emitUser({ uid: 'user-999', email: 'b@example.com' });

    expect(mockDocs.unsubscribe).toHaveBeenCalledTimes(1);
    expect(mockDocs.paths).toEqual(['users/user-123', 'users/user-999']);
    expect(result.current.session).toMatchObject({ account: { status: 'loading' } });
  });

  it('expõe login, saída e cadastro com a flag registering', async () => {
    let finish: (uid: string) => void = () => undefined;
    mockCreateAccount.mockImplementation(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    const { result } = await renderHook(() => useSession(), { wrapper });

    await act(() => result.current.signIn('maria@example.com', 'senha1234'));
    expect(mockAuth.signIn).toHaveBeenCalledWith('auth', 'maria@example.com', 'senha1234');

    let registration: Promise<void> = Promise.resolve();
    await act(async () => {
      registration = result.current.register({} as SignUpData);
      await Promise.resolve();
    });
    expect(result.current.registering).toBe(true);
    await act(async () => {
      finish('user-123');
      await registration;
    });
    expect(result.current.registering).toBe(false);
    expect(mockCreateAccount).toHaveBeenCalledWith('auth', 'db', {} as SignUpData);

    await act(() => result.current.signOut());
    expect(mockAuth.signOut).toHaveBeenCalledWith('auth');
  });

  it('desliga registering mesmo quando o cadastro falha', async () => {
    mockCreateAccount.mockRejectedValue(new Error('falhou'));
    const { result } = await renderHook(() => useSession(), { wrapper });
    await act(async () => {
      await expect(result.current.register({} as SignUpData)).rejects.toThrow('falhou');
    });
    expect(result.current.registering).toBe(false);
  });
});

describe('hooks fora do provedor / sem conta', () => {
  it('useSession exige o provedor', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(renderHook(() => useSession())).rejects.toThrow('dentro de <SessionProvider>');
  });

  it('useAccount exige conta carregada', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    function Probe() {
      useAccount();
      return <Text>ok</Text>;
    }
    await expect(render(<Probe />, { wrapper })).rejects.toThrow('useAccount requer');
  });
});
