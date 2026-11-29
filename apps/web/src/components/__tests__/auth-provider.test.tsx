import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';

import { AuthProvider, useAnalyst, useAuth } from '@/components/providers/auth-provider';
import { DomainError } from '@/lib/errors';

interface FakeUser {
  uid: string;
  email: string | null;
  isAnonymous: boolean;
  getIdTokenResult: () => Promise<{ claims: Record<string, unknown> }>;
}

type EnvResult =
  { ok: true; env: { demoAccessEnabled: boolean } } | { ok: false; missing: string[] };

let envResult: EnvResult;
let authListener: ((user: FakeUser | null) => void) | undefined;
const mockSignInWithEmail = jest.fn<(...args: unknown[]) => Promise<{ user: FakeUser }>>();
const mockSignInAnonymously = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockSignOut = jest.fn<(...args: unknown[]) => Promise<void>>();

jest.mock('@/lib/env', () => ({ readClientEnv: () => envResult }));
jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ auth: 'fake-auth' }) }));
jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_auth: unknown, cb: (user: FakeUser | null) => void) => {
    authListener = cb;
    return () => undefined;
  },
  signInWithEmailAndPassword: (...args: unknown[]) => mockSignInWithEmail(...args),
  signInAnonymously: (...args: unknown[]) => mockSignInAnonymously(...args),
  signOut: (...args: unknown[]) => mockSignOut(...args),
}));

function user(overrides: Partial<FakeUser> & { role?: string } = {}): FakeUser {
  const { role, ...rest } = overrides;
  return {
    uid: 'u1',
    email: 'ana@nexpay.dev',
    isAnonymous: false,
    getIdTokenResult: () => Promise.resolve({ claims: role ? { role } : {} }),
    ...rest,
  };
}

function Probe() {
  const { state, demoAccessEnabled, signIn, signInDemo, signOut } = useAuth();
  const [error, setError] = useState('');
  return (
    <div>
      <p data-testid="status">{state.status}</p>
      <p data-testid="label">{state.analyst?.label ?? '-'}</p>
      <p data-testid="demo">{String(state.analyst?.isDemo ?? '-')}</p>
      <p data-testid="demo-enabled">{String(demoAccessEnabled)}</p>
      <p data-testid="error">{error}</p>
      <button
        onClick={() => signIn('ana@nexpay.dev', 'segredo').catch((e: Error) => setError(e.message))}
      >
        entrar
      </button>
      <button onClick={() => void signInDemo()}>demo</button>
      <button onClick={() => void signOut()}>sair</button>
    </div>
  );
}

function renderProvider() {
  return render(
    <AuthProvider>
      <Probe />
    </AuthProvider>,
  );
}

beforeEach(() => {
  envResult = { ok: true, env: { demoAccessEnabled: true } };
  authListener = undefined;
  mockSignInWithEmail.mockReset();
  mockSignInAnonymously.mockReset().mockResolvedValue({});
  mockSignOut.mockReset().mockResolvedValue();
});

describe('AuthProvider', () => {
  it('exibe as variáveis ausentes quando o Firebase não está configurado', () => {
    envResult = { ok: false, missing: ['NEXT_PUBLIC_FIREBASE_API_KEY'] };
    renderProvider();
    expect(screen.getByRole('alert')).toHaveTextContent('Firebase não configurado');
    expect(screen.getByRole('alert')).toHaveTextContent('NEXT_PUBLIC_FIREBASE_API_KEY');
    expect(screen.queryByTestId('status')).not.toBeInTheDocument();
  });

  it('fica em loading até o Firebase informar a sessão', () => {
    renderProvider();
    expect(screen.getByTestId('status')).toHaveTextContent('loading');
    act(() => authListener?.(null));
    expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated');
  });

  it('autentica analista com custom claim', async () => {
    renderProvider();
    act(() => authListener?.(user({ role: 'analyst' })));
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('label')).toHaveTextContent('ana@nexpay.dev');
    expect(screen.getByTestId('demo')).toHaveTextContent('false');
  });

  it('autentica a sessão anônima como Acesso Demo', async () => {
    renderProvider();
    act(() => authListener?.(user({ isAnonymous: true, email: null })));
    await waitFor(() => expect(screen.getByTestId('label')).toHaveTextContent('Acesso Demo'));
    expect(screen.getByTestId('demo')).toHaveTextContent('true');
  });

  it('encerra a sessão de usuários sem perfil de analista', async () => {
    renderProvider();
    act(() => authListener?.(user()));
    await waitFor(() => expect(mockSignOut).toHaveBeenCalledWith('fake-auth'));
    expect(screen.getByTestId('status')).toHaveTextContent('loading');
  });

  it('volta para não autenticado se a leitura das claims falhar', async () => {
    renderProvider();
    act(() =>
      authListener?.(user({ getIdTokenResult: () => Promise.reject(new Error('offline')) })),
    );
    await waitFor(() => expect(screen.getByTestId('status')).toHaveTextContent('unauthenticated'));
  });

  it('signIn rejeita usuário sem perfil de analista e encerra a sessão', async () => {
    mockSignInWithEmail.mockResolvedValue({ user: user() });
    renderProvider();
    await userEvent.click(screen.getByRole('button', { name: 'entrar' }));
    await waitFor(() =>
      expect(screen.getByTestId('error')).toHaveTextContent('não tem perfil de analista'),
    );
    expect(mockSignInWithEmail).toHaveBeenCalledWith('fake-auth', 'ana@nexpay.dev', 'segredo');
    expect(mockSignOut).toHaveBeenCalled();
  });

  it('signIn aceita analista sem encerrar a sessão', async () => {
    mockSignInWithEmail.mockResolvedValue({ user: user({ role: 'analyst' }) });
    renderProvider();
    await userEvent.click(screen.getByRole('button', { name: 'entrar' }));
    await waitFor(() => expect(mockSignInWithEmail).toHaveBeenCalled());
    expect(mockSignOut).not.toHaveBeenCalled();
    expect(screen.getByTestId('error')).toBeEmptyDOMElement();
  });

  it('signInDemo usa login anônimo e signOut encerra a sessão', async () => {
    renderProvider();
    await userEvent.click(screen.getByRole('button', { name: 'demo' }));
    expect(mockSignInAnonymously).toHaveBeenCalledWith('fake-auth');
    await userEvent.click(screen.getByRole('button', { name: 'sair' }));
    expect(mockSignOut).toHaveBeenCalledWith('fake-auth');
  });

  it('expõe a flag de acesso demo', () => {
    envResult = { ok: true, env: { demoAccessEnabled: false } };
    renderProvider();
    expect(screen.getByTestId('demo-enabled')).toHaveTextContent('false');
  });
});

describe('hooks de contexto', () => {
  it('useAuth exige o AuthProvider', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe />)).toThrow('useAuth deve ser usado dentro de <AuthProvider>');
  });

  it('useAnalyst exige sessão autenticada', () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    function NeedsAnalyst() {
      useAnalyst();
      return null;
    }
    expect(() =>
      render(
        <AuthProvider>
          <NeedsAnalyst />
        </AuthProvider>,
      ),
    ).toThrow('useAnalyst requer sessão autenticada');
  });

  it('DomainError carrega a mensagem para a UI', () => {
    expect(new DomainError('x').name).toBe('DomainError');
  });
});
