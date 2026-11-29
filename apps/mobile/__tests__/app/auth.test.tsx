import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import type * as ReactNative from 'react-native';

import SignUpScreen from '@/app/(auth)/cadastro';
import LoginScreen from '@/app/(auth)/login';
import type { SessionState } from '@/components/providers/session-provider';
import { DomainError } from '@/lib/errors';
import type { SignUpData } from '@/services/accounts';
import type { ViaCepAddress } from '@/services/viacep';

const mockRouter = { push: jest.fn(), back: jest.fn() };
const mockSession = {
  session: { status: 'signedOut' } as SessionState,
  signIn: jest.fn<(email: string, password: string) => Promise<void>>(),
  register: jest.fn<(data: SignUpData) => Promise<void>>(),
};
const mockLookupCep = jest.fn<(cep: string) => Promise<ViaCepAddress | null>>();

jest.mock('expo-router', () => {
  const { Text } = jest.requireActual<typeof ReactNative>('react-native');
  return {
    useRouter: () => mockRouter,
    Redirect: ({ href }: { href: string }) => <Text>{`redirect:${href}`}</Text>,
  };
});
jest.mock('@/components/providers/session-provider', () => ({ useSession: () => mockSession }));
jest.mock('@/services/viacep', () => ({ lookupCep: (cep: string) => mockLookupCep(cep) }));

const PAULISTA: ViaCepAddress = {
  cep: '01310100',
  street: 'Avenida Paulista',
  neighborhood: 'Bela Vista',
  city: 'São Paulo',
  state: 'SP',
};

beforeEach(() => {
  jest.clearAllMocks();
  mockSession.session = { status: 'signedOut' };
  mockSession.signIn.mockResolvedValue();
  mockSession.register.mockResolvedValue();
  mockLookupCep.mockResolvedValue(PAULISTA);
});

describe('LoginScreen', () => {
  it('valida e entra com o e-mail normalizado', async () => {
    const user = userEvent.setup();
    await render(<LoginScreen />);

    await user.press(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('E-mail inválido')).toBeOnTheScreen();
    expect(screen.getByText('A senha deve ter no mínimo 6 caracteres')).toBeOnTheScreen();
    expect(mockSession.signIn).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText('E-mail'), ' Maria@Example.com ');
    await user.type(screen.getByLabelText('Senha'), 'senha1234');
    await user.press(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() =>
      expect(mockSession.signIn).toHaveBeenCalledWith('maria@example.com', 'senha1234'),
    );
  });

  it('mostra o erro traduzido do login', async () => {
    mockSession.signIn.mockRejectedValue({ code: 'auth/invalid-credential' });
    const user = userEvent.setup();
    await render(<LoginScreen />);
    await user.type(screen.getByLabelText('E-mail'), 'maria@example.com');
    await user.type(screen.getByLabelText('Senha'), 'errada1');
    await user.press(screen.getByRole('button', { name: 'Entrar' }));
    expect(await screen.findByText('E-mail ou senha incorretos.')).toBeOnTheScreen();
  });

  it('leva ao cadastro', async () => {
    await render(<LoginScreen />);
    await userEvent.setup().press(screen.getByRole('button', { name: 'Abrir minha conta' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/cadastro');
  });

  it('redireciona sessão sem conta para retomar o cadastro', async () => {
    mockSession.session = {
      status: 'signedIn',
      user: { email: 'maria@example.com' } as never,
      account: { status: 'missing' },
    };
    await render(<LoginScreen />);
    expect(screen.getByText('redirect:/cadastro')).toBeOnTheScreen();
  });
});

describe('SignUpScreen', () => {
  async function fillPersonal(
    user: ReturnType<typeof userEvent.setup>,
    email = 'maria@example.com',
  ) {
    await user.type(screen.getByLabelText('Nome completo'), 'Maria da Silva');
    await user.type(screen.getByLabelText('CPF'), '52998224725');
    if (email) await user.type(screen.getByLabelText('E-mail'), email);
    await user.type(screen.getByLabelText('Celular'), '11987654321');
    await user.type(screen.getByLabelText('Renda ou benefício mensal'), '300000');
  }

  it('conduz as 3 etapas, busca o CEP e cria a conta', async () => {
    const user = userEvent.setup();
    await render(<SignUpScreen />);
    expect(screen.getByText('Etapa 1 de 3 · Dados pessoais')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Informe o nome completo')).toBeOnTheScreen();
    expect(screen.getByText('Informe o CPF')).toBeOnTheScreen();

    await fillPersonal(user);
    expect(screen.getByLabelText('CPF')).toHaveDisplayValue('529.982.247-25');
    expect(screen.getByLabelText('Celular')).toHaveDisplayValue('(11) 98765-4321');
    expect(screen.getByLabelText('Renda ou benefício mensal')).toHaveDisplayValue('R$ 3.000,00');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText('Etapa 2 de 3 · Endereço')).toBeOnTheScreen();
    await user.type(screen.getByLabelText('CEP'), '01310100');
    await waitFor(() =>
      expect(screen.getByLabelText('Logradouro')).toHaveDisplayValue('Avenida Paulista'),
    );
    expect(mockLookupCep).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('UF')).toHaveDisplayValue('SP');
    await user.type(screen.getByLabelText('Número'), '1000');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText('Etapa 3 de 3 · Senha de acesso')).toBeOnTheScreen();
    await user.type(screen.getByLabelText('Senha'), 'senha1234');
    await user.type(screen.getByLabelText('Confirme a senha'), 'senha9999');
    await user.press(screen.getByRole('button', { name: 'Criar minha conta' }));
    expect(await screen.findByText('As senhas não conferem')).toBeOnTheScreen();

    await user.clear(screen.getByLabelText('Confirme a senha'));
    await user.type(screen.getByLabelText('Confirme a senha'), 'senha1234');
    await user.press(screen.getByRole('button', { name: 'Criar minha conta' }));

    await waitFor(() =>
      expect(mockSession.register).toHaveBeenCalledWith({
        personal: {
          fullName: 'Maria da Silva',
          cpf: '52998224725',
          email: 'maria@example.com',
          phone: '11987654321',
          monthlyIncome: 300_000,
        },
        address: { ...PAULISTA, number: '1000' },
        password: 'senha1234',
      }),
    );
  });

  it('permite preencher o endereço manualmente quando o CEP não existe', async () => {
    mockLookupCep.mockResolvedValue(null);
    const user = userEvent.setup();
    await render(<SignUpScreen />);
    await fillPersonal(user);
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    await user.type(await screen.findByLabelText('CEP'), '99999999');
    expect(
      await screen.findByText('CEP não encontrado. Preencha o endereço manualmente.'),
    ).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Informe o logradouro')).toBeOnTheScreen();
    expect(screen.getByText('UF inválida')).toBeOnTheScreen();
  });

  it('informa falha na consulta do CEP e permite tentar de novo', async () => {
    mockLookupCep.mockRejectedValueOnce(new DomainError('Não foi possível consultar o CEP.'));
    const user = userEvent.setup();
    await render(<SignUpScreen />);
    await fillPersonal(user);
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    await user.type(await screen.findByLabelText('CEP'), '01310100');
    expect(await screen.findByText('Não foi possível consultar o CEP.')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Buscar' }));
    await waitFor(() => expect(screen.getByLabelText('Bairro')).toHaveDisplayValue('Bela Vista'));
  });

  it('retoma cadastro com e-mail travado e conclui sem pedir senha', async () => {
    mockSession.session = {
      status: 'signedIn',
      user: { email: 'maria@example.com' } as never,
      account: { status: 'missing' },
    };
    const user = userEvent.setup();
    await render(<SignUpScreen />);

    const email = screen.getByLabelText('E-mail');
    expect(email).toHaveDisplayValue('maria@example.com');
    expect(email).toHaveProp('editable', false);
    await fillPersonal(user, '');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    await user.type(await screen.findByLabelText('CEP'), '01310100');
    await waitFor(() => expect(screen.getByLabelText('Cidade')).toHaveDisplayValue('São Paulo'));
    await user.type(screen.getByLabelText('Número'), '1000');
    await user.press(screen.getByRole('button', { name: 'Concluir cadastro' }));

    await waitFor(() =>
      expect(mockSession.register).toHaveBeenCalledWith(
        expect.objectContaining({ password: undefined }),
      ),
    );
  });

  it('volta entre as etapas preservando o que foi digitado', async () => {
    const user = userEvent.setup();
    await render(<SignUpScreen />);
    await fillPersonal(user);
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    await user.type(await screen.findByLabelText('CEP'), '01310100');
    await waitFor(() =>
      expect(screen.getByLabelText('Logradouro')).toHaveDisplayValue('Avenida Paulista'),
    );
    await user.type(screen.getByLabelText('Número'), '10');
    await user.press(screen.getByRole('button', { name: 'Voltar' }));

    expect(await screen.findByText('Etapa 1 de 3 · Dados pessoais')).toBeOnTheScreen();
    expect(screen.getByLabelText('CPF')).toHaveDisplayValue('529.982.247-25');
    expect(screen.getByLabelText('Renda ou benefício mensal')).toHaveDisplayValue('R$ 3.000,00');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    // Rascunho incompleto mantido e CEP não consultado de novo.
    expect(await screen.findByLabelText('Número')).toHaveDisplayValue('10');
    expect(screen.getByLabelText('CEP')).toHaveDisplayValue('01310-100');
    expect(mockLookupCep).toHaveBeenCalledTimes(1);
    await user.type(screen.getByLabelText('Número'), '00');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText('Etapa 3 de 3 · Senha de acesso')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Voltar' }));
    expect(await screen.findByLabelText('Número')).toHaveDisplayValue('1000');
  });

  it('o voltar do Android retorna à etapa anterior', async () => {
    type BackListener = Parameters<typeof BackHandler.addEventListener>[1];
    const handlers: BackListener[] = [];
    const backPress = {} as Parameters<BackListener>[0];
    jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_event, handler) => {
      handlers.push(handler);
      return {
        remove: () => {
          handlers.splice(handlers.indexOf(handler), 1);
        },
      };
    });
    const user = userEvent.setup();
    await render(<SignUpScreen />);
    expect(handlers).toHaveLength(0);
    await fillPersonal(user);
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    await screen.findByText('Etapa 2 de 3 · Endereço');

    expect(handlers).toHaveLength(1);
    let handled: boolean | null | undefined;
    await waitFor(() => {
      handled = handlers[0]?.(backPress);
    });
    expect(handled).toBe(true);
    expect(await screen.findByText('Etapa 1 de 3 · Dados pessoais')).toBeOnTheScreen();
    expect(handlers).toHaveLength(0);
  });

  it('mostra o erro de criação e mantém os dados para nova tentativa', async () => {
    mockSession.register.mockRejectedValueOnce({ code: 'auth/email-already-in-use' });
    const user = userEvent.setup();
    await render(<SignUpScreen />);
    await fillPersonal(user);
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    await user.type(await screen.findByLabelText('CEP'), '01310100');
    await waitFor(() =>
      expect(screen.getByLabelText('Logradouro')).toHaveDisplayValue('Avenida Paulista'),
    );
    await user.type(screen.getByLabelText('Número'), '1000');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    await user.type(await screen.findByLabelText('Senha'), 'senha1234');
    await user.type(screen.getByLabelText('Confirme a senha'), 'senha1234');
    await user.press(screen.getByRole('button', { name: 'Criar minha conta' }));

    expect(await screen.findByText('Já existe uma conta com este e-mail.')).toBeOnTheScreen();
    await user.press(screen.getByRole('button', { name: 'Criar minha conta' }));
    await waitFor(() => expect(mockSession.register).toHaveBeenCalledTimes(2));
  });
});
