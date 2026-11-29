import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { PixTransferFormData, Transaction, UserAccount } from '@nexpay/shared';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { Share } from 'react-native';
import type * as TransactionServices from '@/services/transactions';

import PixReceiptScreen from '@/app/(app)/pix/comprovante/[id]';
import PixScreen from '@/app/(app)/pix/index';
import { DomainError } from '@/lib/errors';
import { approvedAccount, transaction } from '@/test/fixtures';

const mockRouter = { push: jest.fn(), dismissTo: jest.fn() };
const mockState: { account: UserAccount; params: { id: string } } = {
  account: approvedAccount,
  params: { id: 'tx-1' },
};
const mockSendPix =
  jest.fn<(db: unknown, uid: string, form: PixTransferFormData) => Promise<Transaction>>();
const mockFetchTransaction = jest.fn<(db: unknown, id: string) => Promise<Transaction | null>>();

jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockState.params,
}));
jest.mock('@/components/providers/session-provider', () => ({
  useAccount: () => mockState.account,
}));
jest.mock('@/lib/firebase', () => ({ getFirebase: () => ({ db: 'db' }) }));
jest.mock('@/services/transactions', () => ({
  ...jest.requireActual<typeof TransactionServices>('@/services/transactions'),
  sendPix: (db: unknown, uid: string, form: PixTransferFormData) => mockSendPix(db, uid, form),
  fetchTransaction: (db: unknown, id: string) => mockFetchTransaction(db, id),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockState.account = approvedAccount;
  mockState.params = { id: 'tx-1' };
  mockSendPix.mockResolvedValue(transaction({ id: 'tx-new' }));
  mockFetchTransaction.mockResolvedValue(transaction({ pixKey: '11144477735' }));
});

async function fillForm(
  user: ReturnType<typeof userEvent.setup>,
  key: string,
  amountDigits: string,
) {
  await user.type(screen.getByLabelText('Chave Pix'), key);
  await user.type(screen.getByLabelText('Valor'), amountDigits);
}

describe('PixScreen', () => {
  it('valida chave e saldo com as regras compartilhadas', async () => {
    const user = userEvent.setup();
    await render(<PixScreen />);
    expect(screen.getByText('Saldo disponível: R$ 500,00')).toBeOnTheScreen();

    await fillForm(user, 'chave-invalida', '60000');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(await screen.findByText('Chave Pix inválida')).toBeOnTheScreen();

    await user.clear(screen.getByLabelText('Chave Pix'));
    await user.type(screen.getByLabelText('Chave Pix'), 'joao@example.com');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(
      await screen.findByText('Saldo insuficiente para esta transferência.'),
    ).toBeOnTheScreen();
  });

  it('bloqueia Pix para a própria chave', async () => {
    const user = userEvent.setup();
    await render(<PixScreen />);
    await fillForm(user, 'MARIA@example.com', '1000');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    expect(
      await screen.findByText('Não é possível enviar um Pix para uma chave da própria conta.'),
    ).toBeOnTheScreen();
  });

  it('confirma, envia e abre o comprovante', async () => {
    const user = userEvent.setup();
    await render(<PixScreen />);
    await fillForm(user, '+5521987654321', '2500');
    await user.type(screen.getByLabelText('Mensagem (opcional)'), 'Almoço');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));

    expect(await screen.findByText('Confira os dados')).toBeOnTheScreen();
    expect(screen.getByText('Celular')).toBeOnTheScreen();
    expect(screen.getByText('+55 (21) 98765-4321')).toBeOnTheScreen();
    expect(screen.getByText('R$ 475,00')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Enviar R$ 25,00' }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/pix/comprovante/tx-new'));
    expect(mockSendPix).toHaveBeenCalledWith('db', 'user-123', {
      pixKey: { type: 'PHONE', value: '+5521987654321' },
      amount: 2_500,
      description: 'Almoço',
    });
    expect(await screen.findByLabelText('Chave Pix')).toHaveDisplayValue('');
  });

  it('mantém a confirmação com o erro e permite voltar para editar', async () => {
    mockSendPix.mockRejectedValueOnce(
      new DomainError('Saldo insuficiente para esta transferência.'),
    );
    const user = userEvent.setup();
    await render(<PixScreen />);
    await fillForm(user, 'joao@example.com', '1000');
    await user.press(screen.getByRole('button', { name: 'Continuar' }));
    await user.press(await screen.findByRole('button', { name: 'Enviar R$ 10,00' }));

    expect(await screen.findByText('Pix não enviado')).toBeOnTheScreen();
    expect(mockRouter.push).not.toHaveBeenCalled();
    await user.press(screen.getByRole('button', { name: 'Voltar e editar' }));
    expect(screen.getByLabelText('Chave Pix')).toHaveDisplayValue('joao@example.com');
  });
});

describe('PixReceiptScreen', () => {
  it('exibe o comprovante com CPF mascarado e compartilha', async () => {
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    const user = userEvent.setup();
    await render(<PixReceiptScreen />);

    expect(await screen.findByText('Pix enviado')).toBeOnTheScreen();
    expect(mockFetchTransaction).toHaveBeenCalledWith('db', 'tx-1');
    expect(screen.getByText('R$ 25,00')).toBeOnTheScreen();
    expect(screen.getByText('***.444.777-**')).toBeOnTheScreen();

    await user.press(screen.getByRole('button', { name: 'Compartilhar comprovante' }));
    expect(share).toHaveBeenCalledWith({
      message: expect.stringContaining('Para (CPF): ***.444.777-**'),
    });

    await user.press(screen.getByRole('button', { name: 'Concluir' }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/pix');
  });

  it.each([
    ['inexistente', null],
    ['de outra conta', transaction({ accountId: 'outra-conta' })],
  ])('não exibe comprovante %s', async (_, result) => {
    mockFetchTransaction.mockResolvedValue(result);
    await render(<PixReceiptScreen />);
    expect(await screen.findByText('Comprovante não encontrado.')).toBeOnTheScreen();
  });

  it('informa falha ao carregar', async () => {
    mockFetchTransaction.mockRejectedValue({ code: 'unavailable' });
    await render(<PixReceiptScreen />);
    expect(
      await screen.findByText('Serviço indisponível no momento. Verifique sua conexão.'),
    ).toBeOnTheScreen();
    await userEvent.setup().press(screen.getByRole('button', { name: 'Voltar' }));
    expect(mockRouter.dismissTo).toHaveBeenCalledWith('/pix');
  });

  it('omite a chave quando o lançamento não tem', async () => {
    mockFetchTransaction.mockResolvedValue(transaction({ pixKey: undefined }));
    await render(<PixReceiptScreen />);
    expect(await screen.findByText('Pix enviado')).toBeOnTheScreen();
    expect(screen.queryByText('Tipo de chave')).not.toBeOnTheScreen();
  });
});
