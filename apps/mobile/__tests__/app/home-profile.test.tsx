import AsyncStorage from '@react-native-async-storage/async-storage';
import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Transaction } from '@nexpay/shared';
import { render, screen, userEvent, waitFor, within } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import type * as ReactNative from 'react-native';

import type * as Fixtures from '@/test/fixtures';

import AppTabsLayout from '@/app/(app)/_layout';
import HomeScreen from '@/app/(app)/index';
import ProfileScreen from '@/app/(app)/perfil';
import type { LiveQueryState } from '@/hooks/use-live-query';
import { approvedAccount, transaction } from '@/test/fixtures';

const mockRouter = { push: jest.fn() };
const mockSignOut = jest.fn<() => Promise<void>>();
const mockLive = {
  state: { status: 'loading', data: [], error: null } as LiveQueryState<Transaction>,
  sourceUid: null as string | null,
};

jest.mock('expo-router', () => {
  const { Text, View } = jest.requireActual<typeof ReactNative>('react-native');
  const Tabs = ({ children }: { children: ReactNode }) => <View>{children}</View>;
  Tabs.Screen = ({
    name,
    options,
  }: {
    name: string;
    options: {
      title: string;
      tabBarIcon: (p: { color: string; size: number; focused: boolean }) => ReactNode;
    };
  }) => (
    <View>
      <Text>{`aba:${name}:${options.title}`}</Text>
      {options.tabBarIcon({ color: '#000', size: 20, focused: name === 'index' })}
    </View>
  );
  return { useRouter: () => mockRouter, Tabs };
});
jest.mock('@/components/providers/session-provider', () => ({
  useAccount: () => jest.requireActual<typeof Fixtures>('@/test/fixtures').approvedAccount,
  useSession: () => ({ signOut: mockSignOut }),
}));
jest.mock('@/services/transactions', () => ({
  statementSource: (uid: string) => {
    mockLive.sourceUid = uid;
    return { uid };
  },
}));
jest.mock('@/hooks/use-live-query', () => ({ useLiveQuery: () => mockLive.state }));

const ready = (data: Transaction[]): LiveQueryState<Transaction> => ({
  status: 'ready',
  data,
  error: null,
});

beforeEach(async () => {
  jest.clearAllMocks();
  mockSignOut.mockResolvedValue();
  mockLive.state = { status: 'loading', data: [], error: null };
  await AsyncStorage.clear();
});

describe('HomeScreen', () => {
  const statement = [
    transaction({ id: 'pix', createdAt: '2026-11-28T18:00:00.000Z' }),
    transaction({
      id: 'bonus',
      type: 'KYC_BONUS',
      amount: 10_000,
      description: 'Bônus de abertura de conta',
      createdAt: '2026-11-27T13:00:00.000Z',
    }),
  ];

  it('mostra saldo, atalhos e extrato do titular agrupado por dia', async () => {
    mockLive.state = ready(statement);
    const user = userEvent.setup();
    await render(<HomeScreen />);

    expect(mockLive.sourceUid).toBe('user-123');
    expect(screen.getByText('Olá, Maria')).toBeOnTheScreen();
    expect(screen.getByLabelText('Saldo R$ 500,00')).toBeOnTheScreen();
    expect(screen.getByText('Sábado, 28 de novembro')).toBeOnTheScreen();
    expect(screen.getByText('Sexta-feira, 27 de novembro')).toBeOnTheScreen();
    expect(screen.getByText('− R$ 25,00')).toBeOnTheScreen();
    expect(screen.getByText('+ R$ 100,00')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Pix' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/pix');
    await user.press(screen.getByRole('button', { name: 'Consignado' }));
    expect(mockRouter.push).toHaveBeenCalledWith('/consignado');
  });

  it('abre o comprovante apenas de Pix enviado', async () => {
    mockLive.state = ready(statement);
    const user = userEvent.setup();
    await render(<HomeScreen />);
    await user.press(screen.getByRole('button', { name: /^Pix enviado, Almoço/ }));
    expect(mockRouter.push).toHaveBeenCalledWith('/pix/comprovante/pix');
    expect(screen.queryByRole('button', { name: /^Bônus de abertura/ })).not.toBeOnTheScreen();
  });

  it('oculta saldo e valores e lembra a preferência', async () => {
    mockLive.state = ready(statement);
    const user = userEvent.setup();
    await render(<HomeScreen />);
    await user.press(screen.getByRole('button', { name: 'Ocultar saldo' }));

    expect(screen.getByLabelText('Saldo oculto')).toHaveTextContent('R$ ••••••');
    expect(screen.queryByText('− R$ 25,00')).not.toBeOnTheScreen();
    expect(screen.getAllByText('••••')).toHaveLength(2);
    await waitFor(async () =>
      expect(await AsyncStorage.getItem('nexpay:balance-hidden')).toBe('true'),
    );
    expect(screen.getByRole('button', { name: 'Mostrar saldo' })).toBeOnTheScreen();
  });

  it('filtra o extrato por tipo', async () => {
    mockLive.state = ready(statement);
    const user = userEvent.setup();
    await render(<HomeScreen />);
    const filters = screen.getByLabelText('Filtrar extrato por tipo');

    await user.press(within(filters).getByRole('radio', { name: 'Bônus' }));
    expect(within(filters).getByRole('radio', { name: 'Bônus' })).toBeSelected();
    expect(screen.queryByText('− R$ 25,00')).not.toBeOnTheScreen();
    expect(screen.getByText('+ R$ 100,00')).toBeOnTheScreen();

    await user.press(within(filters).getByRole('radio', { name: 'Pix recebido' }));
    expect(screen.getByText('Nada por aqui')).toBeOnTheScreen();
  });

  it('mostra carregamento, extrato vazio e erro', async () => {
    const { rerender } = await render(<HomeScreen />);
    expect(screen.getByLabelText('Carregando extrato')).toBeOnTheScreen();

    mockLive.state = ready([]);
    await rerender(<HomeScreen />);
    expect(screen.getByText('Nenhuma movimentação ainda')).toBeOnTheScreen();

    mockLive.state = { status: 'error', data: [], error: 'Sem conexão.' };
    await rerender(<HomeScreen />);
    expect(screen.getByText('Não foi possível atualizar o extrato')).toBeOnTheScreen();
    expect(screen.getByText('Sem conexão.')).toBeOnTheScreen();
  });
});

describe('ProfileScreen', () => {
  it('exibe dados formatados e sai da conta', async () => {
    await render(<ProfileScreen />);
    expect(screen.getByText('Conta aprovada')).toBeOnTheScreen();
    expect(screen.getByText('529.982.247-25')).toBeOnTheScreen();
    expect(screen.getByText('(11) 98765-4321')).toBeOnTheScreen();
    expect(screen.getByText('R$ 3.000,00')).toBeOnTheScreen();
    expect(screen.getByText('São Paulo/SP · CEP 01310-100')).toBeOnTheScreen();
    expect(approvedAccount.address.street).toBe('Avenida Paulista');

    await userEvent.setup().press(screen.getByRole('button', { name: 'Sair da conta' }));
    expect(mockSignOut).toHaveBeenCalled();
  });
});

describe('AppTabsLayout', () => {
  it('declara as quatro abas do app', async () => {
    await render(<AppTabsLayout />);
    expect(screen.getAllByText(/^aba:/).map((n) => n.props.children as string)).toEqual([
      'aba:index:Início',
      'aba:pix:Pix',
      'aba:consignado:Crédito',
      'aba:perfil:Perfil',
    ]);
  });
});
