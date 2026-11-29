import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import BackofficeLayout from '@/app/(backoffice)/layout';
import type { Analyst } from '@/components/providers/auth-provider';
import { analyst } from '@/test/fixtures';

type State =
  | { status: 'loading' | 'unauthenticated'; analyst: null }
  | { status: 'authenticated'; analyst: Analyst };

let state: State;
let pathname: string;
const mockReplace = jest.fn();
const mockSignOut = jest.fn<() => Promise<void>>();
const mockToastError = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => pathname,
}));
jest.mock('@/components/providers/auth-provider', () => ({
  useAuth: () => ({ state, signOut: mockSignOut }),
}));
jest.mock('sonner', () => ({ toast: { error: (...args: unknown[]) => mockToastError(...args) } }));

function renderLayout() {
  return render(
    <BackofficeLayout>
      <p>conteúdo protegido</p>
    </BackofficeLayout>,
  );
}

beforeEach(() => {
  state = { status: 'authenticated', analyst };
  pathname = '/credito';
  mockReplace.mockReset();
  mockSignOut.mockReset().mockResolvedValue();
  mockToastError.mockReset();
});

describe('BackofficeLayout (guarda de rota)', () => {
  it('aguarda a verificação da sessão sem renderizar o conteúdo', () => {
    state = { status: 'loading', analyst: null };
    renderLayout();
    expect(screen.getByRole('status')).toHaveTextContent('Verificando sessão');
    expect(screen.queryByText('conteúdo protegido')).not.toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('redireciona para o login sem sessão', () => {
    state = { status: 'unauthenticated', analyst: null };
    renderLayout();
    expect(mockReplace).toHaveBeenCalledWith('/login');
    expect(screen.queryByText('conteúdo protegido')).not.toBeInTheDocument();
  });

  it('renderiza o shell com navegação e analista autenticado', () => {
    renderLayout();
    expect(screen.getByText('conteúdo protegido')).toBeInTheDocument();
    expect(screen.getByText('analista@nexpay.dev')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Mesa de crédito/ })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: /Auditoria/ })).not.toHaveAttribute('aria-current');
    expect(screen.queryByText('Modo demonstração')).not.toBeInTheDocument();
  });

  it('sinaliza o modo demonstração', () => {
    state = {
      status: 'authenticated',
      analyst: { ...analyst, isDemo: true, label: 'Acesso Demo' },
    };
    renderLayout();
    expect(screen.getByText('Modo demonstração')).toBeInTheDocument();
  });

  it('encerra a sessão e informa falhas', async () => {
    renderLayout();
    await userEvent.click(screen.getByRole('button', { name: /Sair/ }));
    expect(mockSignOut).toHaveBeenCalled();

    mockSignOut.mockRejectedValue(new Error('offline'));
    await userEvent.click(screen.getByRole('button', { name: /Sair/ }));
    await waitFor(() =>
      expect(mockToastError).toHaveBeenCalledWith('Erro inesperado. Tente novamente.'),
    );
  });
});
