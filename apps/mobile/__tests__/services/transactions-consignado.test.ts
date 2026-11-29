import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { parsePixKey } from '@nexpay/shared';
import type { Firestore } from 'firebase/firestore';

import { committedInstallmentsOf, myProposalsSource, submitProposal } from '@/services/consignado';
import {
  fetchTransaction,
  ownPixKeys,
  sendPix,
  statementSource,
  STATEMENT_LIMIT,
} from '@/services/transactions';
import { createFakeStore, fakeSnapshot, type FakeStore } from '@/test/fake-firestore';
import { approvedAccount, pendingAccount, proposal, transaction } from '@/test/fixtures';

let mockStore: FakeStore;
let mockAutoId: number;
const mockSetDoc = jest.fn<(ref: { path: string; id?: string }, data: unknown) => Promise<void>>();

jest.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ path: name }),
  doc: (parent: unknown, col?: string, id?: string) => {
    // doc(db, col, id) ou doc(collectionRef) → ID automático.
    if (col !== undefined) return { path: `${col}/${id ?? ''}`, id };
    mockAutoId += 1;
    const generated = `auto-${mockAutoId}`;
    return { path: `${(parent as { path: string }).path}/${generated}`, id: generated };
  },
  query: (...parts: unknown[]) => ({ parts }),
  where: (...args: unknown[]) => ({ where: args }),
  orderBy: (...args: unknown[]) => ({ orderBy: args }),
  limit: (n: number) => ({ limit: n }),
  getDoc: (ref: { path: string }) => mockStore.getDoc(ref),
  setDoc: (ref: { path: string }, data: unknown) => mockSetDoc(ref, data),
  runTransaction: (db: unknown, fn: Parameters<FakeStore['runTransaction']>[1]) =>
    mockStore.runTransaction(db, fn),
}));

const db = {} as Firestore;
const FIXED_NOW = '2026-11-29T12:00:00.000Z';
const { uid: _uid, ...accountData } = approvedAccount;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(FIXED_NOW), doNotFake: ['nextTick', 'setImmediate'] });
  mockStore = createFakeStore({ 'users/user-123': accountData });
  mockAutoId = 0;
  mockSetDoc.mockReset().mockResolvedValue();
});

afterEach(() => {
  jest.useRealTimers();
});

const pixForm = (key: string, amount: number, description?: string) => {
  const pixKey = parsePixKey(key);
  if (!pixKey) throw new Error('chave inválida no teste');
  return { pixKey, amount, description };
};

describe('statementSource', () => {
  it('consulta os lançamentos do titular, mais recentes primeiro, com limite', () => {
    expect(statementSource('user-123').query(db)).toEqual({
      parts: [
        { path: 'transactions' },
        { where: ['accountId', '==', 'user-123'] },
        { orderBy: ['createdAt', 'desc'] },
        { limit: STATEMENT_LIMIT },
      ],
    });
  });
});

describe('ownPixKeys', () => {
  it('lista CPF, e-mail e celular com +55', () => {
    expect(ownPixKeys(approvedAccount)).toEqual([
      '52998224725',
      'maria@example.com',
      '+5511987654321',
    ]);
  });
});

describe('sendPix', () => {
  it('debita o saldo e grava o PIX_OUT na mesma transação', async () => {
    const result = await sendPix(db, 'user-123', pixForm('joao@example.com', 2_500, 'Almoço'));

    const expected = {
      id: 'pix-auto-1',
      accountId: 'user-123',
      type: 'PIX_OUT',
      amount: 2_500,
      description: 'Almoço',
      pixKey: 'joao@example.com',
      createdAt: FIXED_NOW,
    };
    expect(result).toEqual(expected);
    expect(mockStore.writes).toEqual([
      { op: 'set', path: 'transactions/pix-auto-1', data: expected },
      {
        op: 'update',
        path: 'users/user-123',
        data: { balance: 47_500, lastDebitTransactionId: 'pix-auto-1', updatedAt: FIXED_NOW },
      },
    ]);
  });

  it('gera descrição padrão com a chave mascarada', async () => {
    const result = await sendPix(db, 'user-123', pixForm('11144477735', 1_000, ''));
    expect(result.description).toBe('Pix para CPF ***.444.777-**');
  });

  it('permite enviar exatamente o saldo disponível', async () => {
    await sendPix(db, 'user-123', pixForm('joao@example.com', 50_000));
    expect(mockStore.writeTo('users/user-123')?.data).toMatchObject({ balance: 0 });
  });

  it.each([
    [
      'saldo insuficiente (relido na transação)',
      { balance: 1_000 },
      'joao@example.com',
      'Saldo insuficiente',
    ],
    [
      'conta não aprovada',
      { accountStatus: 'PENDING_KYC' },
      'joao@example.com',
      'ainda não está liberada',
    ],
    ['chave da própria conta', {}, '+5511987654321', 'própria conta'],
    ['chave do próprio CPF', {}, '529.982.247-25', 'própria conta'],
  ])('bloqueia: %s, sem gravar nada', async (_, override, key, message) => {
    mockStore.docs.set('users/user-123', { ...accountData, ...override });
    await expect(sendPix(db, 'user-123', pixForm(key, 2_500))).rejects.toThrow(message);
    expect(mockStore.writes).toEqual([]);
  });

  it('falha se a conta não puder ser lida', async () => {
    mockStore.docs.delete('users/user-123');
    await expect(sendPix(db, 'user-123', pixForm('joao@example.com', 100))).rejects.toThrow(
      'Não foi possível carregar sua conta.',
    );
  });
});

describe('fetchTransaction', () => {
  it('lê e valida o lançamento', async () => {
    mockStore.docs.set('transactions/tx-1', transaction());
    await expect(fetchTransaction(db, 'tx-1')).resolves.toEqual(transaction());
  });

  it('retorna null para inexistente ou fora do contrato', async () => {
    await expect(fetchTransaction(db, 'nada')).resolves.toBeNull();
    mockStore.docs.set('transactions/bad', { amount: -1 });
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    await expect(fetchTransaction(db, 'bad')).resolves.toBeNull();
  });
});

describe('consignado', () => {
  it('consulta as propostas do titular', () => {
    expect(myProposalsSource('user-123').query(db)).toEqual({
      parts: [
        { path: 'consignado_requests' },
        { where: ['accountId', '==', 'user-123'] },
        { orderBy: ['createdAt', 'desc'] },
      ],
    });
    const snap = fakeSnapshot('consignado_requests/loan-1', proposal());
    expect(myProposalsSource('user-123').parse(snap as never)).toEqual(proposal());
  });

  it('soma apenas parcelas de consignados aprovados', () => {
    const proposals = [
      proposal({ id: 'a', status: 'APPROVED', monthlyInstallmentAmount: 10_000 }),
      proposal({ id: 'b', status: 'REJECTED', monthlyInstallmentAmount: 20_000 }),
      proposal({ id: 'c', status: 'UNDER_REVIEW' }),
    ];
    expect(committedInstallmentsOf(approvedAccount, proposals)).toBe(10_000);
  });

  it('envia proposta com parcela recalculada pelo motor compartilhado', async () => {
    const result = await submitProposal(
      db,
      approvedAccount,
      { requestedAmount: 1_000_000, installments: 24 },
      [],
    );
    const expected = proposal({ id: 'auto-1', createdAt: FIXED_NOW, updatedAt: FIXED_NOW });
    expect(result).toEqual(expected);
    expect(mockSetDoc).toHaveBeenCalledWith(
      { path: 'consignado_requests/auto-1', id: 'auto-1' },
      expected,
    );
  });

  it.each([
    [
      'proposta já em análise',
      approvedAccount,
      [proposal({ status: 'UNDER_REVIEW' })],
      1_000_000,
      'já tem uma proposta em análise',
    ],
    ['conta não aprovada', pendingAccount, [], 1_000_000, 'não está liberada para crédito'],
    ['abaixo do mínimo', approvedAccount, [], 10_000, 'valor mínimo'],
    [
      'margem comprometida por consignado aprovado',
      approvedAccount,
      [proposal({ id: 'old', status: 'APPROVED', monthlyInstallmentAmount: 100_000 })],
      1_000_000,
      'margem',
    ],
  ])('bloqueia: %s', async (_, account, proposals, requestedAmount, message) => {
    await expect(
      submitProposal(db, account, { requestedAmount, installments: 24 }, proposals),
    ).rejects.toThrow(new RegExp(message, 'i'));
    expect(mockSetDoc).not.toHaveBeenCalled();
  });
});
