import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type * as ReactNative from 'react-native';

import RootLayout from '@/app/_layout';
import type { AccountState, SessionState } from '@/components/providers/session-provider';
import type { EnvResult } from '@/lib/env';
import { approvedAccount, pendingAccount } from '@/test/fixtures';

const mockState = {
  env: { ok: true } as EnvResult,
  session: { status: 'initializing' } as SessionState,
  registering: false,
  signOut: jest.fn<() => Promise<void>>(),
  hideSplash: jest.fn<() => Promise<void>>(),
};

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: () => Promise.resolve(),
  hideAsync: () => mockState.hideSplash(),
}));
jest.mock('@/lib/env', () => ({ readClientEnv: () => mockState.env }));
jest.mock('@/components/providers/session-provider', () => ({
  SessionProvider: ({ children }: { children: ReactNode }) => children,
  useSession: () => ({
    session: mockState.session,
    registering: mockState.registering,
    signOut: mockState.signOut,
  }),
}));
// Stack simplificado: renderiza apenas os grupos cujo guard está ativo.
jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  const Stack = ({ children }: { children: ReactNode }) => children;
  Stack.Protected = ({ guard, children }: { guard: boolean; children: ReactNode }) =>
    guard ? children : null;
  Stack.Screen = ({ name }: { name: string }) => <Text>{`grupo:${name}`}</Text>;
  return { Stack };
});

const signedIn = (account: AccountState): SessionState => ({
  status: 'signedIn',
  user: { uid: 'user-123' } as never,
  account,
});

beforeEach(() => {
  mockState.env = { ok: true } as EnvResult;
  mockState.session = { status: 'initializing' };
  mockState.registering = false;
  mockState.signOut.mockReset().mockResolvedValue();
  mockState.hideSplash.mockReset().mockResolvedValue();
});

describe('RootLayout', () => {
  it('mantém a splash enquanto a sessão inicializa', async () => {
    await render(<RootLayout />);
    expect(screen.queryByText(/grupo:/)).not.toBeOnTheScreen();
    expect(mockState.hideSplash).not.toHaveBeenCalled();
  });

  it.each<[string, SessionState, boolean, string]>([
    ['sem sessão', { status: 'signedOut' }, false, 'grupo:(auth)'],
    ['cadastro sem documento de conta', signedIn({ status: 'missing' }), false, 'grupo:(auth)'],
    [
      'cadastro em andamento',
      signedIn({ status: 'ready', account: pendingAccount }),
      true,
      'grupo:(auth)',
    ],
    [
      'conta em KYC',
      signedIn({ status: 'ready', account: pendingAccount }),
      false,
      'grupo:(onboarding)',
    ],
    [
      'conta reprovada',
      signedIn({ status: 'ready', account: { ...pendingAccount, accountStatus: 'REJECTED' } }),
      false,
      'grupo:(onboarding)',
    ],
    [
      'conta aprovada',
      signedIn({ status: 'ready', account: approvedAccount }),
      false,
      'grupo:(app)',
    ],
  ])('%s → %s', async (_, session, registering, group) => {
    mockState.session = session;
    mockState.registering = registering;
    await render(<RootLayout />);
    expect(screen.getAllByText(/grupo:/).map((node) => node.props.children as string)).toEqual([
      group,
    ]);
    expect(mockState.hideSplash).toHaveBeenCalled();
  });

  it('mostra carregamento enquanto a conta é lida (fora do cadastro)', async () => {
    mockState.session = signedIn({ status: 'loading' });
    await render(<RootLayout />);
    expect(screen.getByLabelText('Carregando sua conta')).toBeOnTheScreen();
  });

  it('permite sair quando a conta não pode ser carregada', async () => {
    mockState.session = signedIn({ status: 'error', message: 'Sem permissão.' });
    await render(<RootLayout />);
    expect(screen.getByText('Sem permissão.')).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Sair' }));
    expect(mockState.signOut).toHaveBeenCalled();
  });

  it('orienta a configuração quando faltam variáveis do Firebase', async () => {
    mockState.env = { ok: false, missing: ['EXPO_PUBLIC_FIREBASE_API_KEY'] };
    await render(<RootLayout />);
    expect(screen.getByText('Firebase não configurado')).toBeOnTheScreen();
    expect(screen.getByText(/EXPO_PUBLIC_FIREBASE_API_KEY/)).toBeOnTheScreen();
    expect(mockState.hideSplash).toHaveBeenCalled();
  });
});
