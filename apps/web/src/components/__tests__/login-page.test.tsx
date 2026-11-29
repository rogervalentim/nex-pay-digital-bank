import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import LoginPage from '@/app/login/page';
import { DomainError } from '@/lib/errors';

type Status = 'loading' | 'authenticated' | 'unauthenticated';

let status: Status;
let demoAccessEnabled: boolean;
const mockReplace = jest.fn();
const mockSignIn = jest.fn<(email: string, password: string) => Promise<void>>();
const mockSignInDemo = jest.fn<() => Promise<void>>();

jest.mock('next/navigation', () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock('@/components/providers/auth-provider', () => ({
  useAuth: () => ({
    state: { status, analyst: null },
    demoAccessEnabled,
    signIn: mockSignIn,
    signInDemo: mockSignInDemo,
    signOut: jest.fn(),
  }),
}));

beforeEach(() => {
  status = 'unauthenticated';
  demoAccessEnabled = true;
  mockReplace.mockReset();
  mockSignIn.mockReset().mockResolvedValue();
  mockSignInDemo.mockReset().mockResolvedValue();
});

describe('LoginPage', () => {
  it('valida os campos com o loginSchema compartilhado', async () => {
    render(<LoginPage />);
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByText('E-mail inválido')).toBeInTheDocument();
    expect(screen.getByText('A senha deve ter no mínimo 6 caracteres')).toBeInTheDocument();
    expect(screen.getByLabelText('E-mail')).toHaveAttribute('aria-invalid', 'true');
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it('envia e-mail normalizado e senha', async () => {
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText('E-mail'), '  Ana@NexPay.dev ');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith('ana@nexpay.dev', 'segredo123'));
  });

  it('exibe o erro de autenticação traduzido', async () => {
    mockSignIn.mockRejectedValue(new DomainError('Este usuário não tem perfil de analista.'));
    render(<LoginPage />);
    await userEvent.type(screen.getByLabelText('E-mail'), 'ana@nexpay.dev');
    await userEvent.type(screen.getByLabelText('Senha'), 'segredo123');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Este usuário não tem perfil de analista.',
    );
  });

  it('entra pelo Acesso Demo Rápido', async () => {
    render(<LoginPage />);
    await userEvent.click(screen.getByRole('button', { name: /Acesso Demo Rápido/ }));
    expect(mockSignInDemo).toHaveBeenCalledTimes(1);
  });

  it('mostra erro e reabilita o botão se o acesso demo falhar', async () => {
    mockSignInDemo.mockRejectedValue(new Error('offline'));
    render(<LoginPage />);
    const demo = screen.getByRole('button', { name: /Acesso Demo Rápido/ });
    await userEvent.click(demo);

    expect(await screen.findByRole('alert')).toHaveTextContent('Erro inesperado');
    expect(demo).toBeEnabled();
  });

  it('oculta o acesso demo quando desabilitado', () => {
    demoAccessEnabled = false;
    render(<LoginPage />);
    expect(screen.queryByRole('button', { name: /Acesso Demo/ })).not.toBeInTheDocument();
  });

  it('redireciona para o dashboard quando já autenticado', () => {
    status = 'authenticated';
    render(<LoginPage />);
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    expect(screen.getByRole('button', { name: 'Entrar' })).toBeDisabled();
  });
});
