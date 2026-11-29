import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { Firestore } from 'firebase/firestore';

import { DomainError } from '@/lib/errors';
import { approveKyc, pendingKycSource, rejectKyc } from '@/lib/firestore/kyc';
import { createFakeStore, type FakeStore } from '@/test/fake-firestore';
import { analyst, pendingAccount } from '@/test/fixtures';

let store: FakeStore;

jest.mock('firebase/firestore', () => ({
  collection: (_db: unknown, name: string) => ({ path: name }),
  doc: (_db: unknown, col: string, id: string) => ({ path: `${col}/${id}` }),
  query: (...parts: unknown[]) => ({ parts }),
  where: (...args: unknown[]) => ({ where: args }),
  orderBy: (...args: unknown[]) => ({ orderBy: args }),
  runTransaction: (db: unknown, fn: Parameters<FakeStore['runTransaction']>[1]) =>
    store.runTransaction(db, fn),
}));

const db = {} as Firestore;
const FIXED_NOW = '2026-11-29T12:00:00.000Z';
const { uid: _uid, ...accountData } = pendingAccount;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(FIXED_NOW), doNotFake: ['nextTick', 'setImmediate'] });
  store = createFakeStore({ 'users/user-123': accountData });
});

afterEach(() => {
  jest.useRealTimers();
});

describe('pendingKycSource', () => {
  it('consulta contas PENDING_KYC em ordem de chegada', () => {
    expect(pendingKycSource.query(db)).toEqual({
      parts: [
        { path: 'users' },
        { where: ['accountStatus', '==', 'PENDING_KYC'] },
        { orderBy: ['createdAt', 'asc'] },
      ],
    });
  });
});

describe('approveKyc', () => {
  it('libera a conta, credita o bônus e grava lançamento + auditoria na mesma transação', async () => {
    await approveKyc(db, 'user-123', analyst);

    expect(store.writes).toHaveLength(3);
    expect(store.writeTo('users/user-123')).toEqual({
      op: 'update',
      path: 'users/user-123',
      data: { accountStatus: 'APPROVED', balance: 10_000, updatedAt: FIXED_NOW },
    });
    expect(store.writeTo('transactions/kyc-bonus-user-123')?.data).toEqual({
      id: 'kyc-bonus-user-123',
      accountId: 'user-123',
      type: 'KYC_BONUS',
      amount: 10_000,
      description: 'Bônus de abertura de conta',
      createdAt: FIXED_NOW,
    });
    expect(store.writeTo('audit_logs/kyc-user-123')?.data).toEqual({
      id: 'kyc-user-123',
      action: 'KYC_APPROVED',
      targetId: 'user-123',
      accountId: 'user-123',
      accountName: 'Maria da Silva',
      analystId: 'analyst-1',
      analystLabel: 'analista@nexpay.dev',
      amount: 10_000,
      createdAt: FIXED_NOW,
    });
  });

  it('soma o bônus ao saldo existente', async () => {
    store.docs.set('users/user-123', { ...accountData, balance: 5_000 });
    await approveKyc(db, 'user-123', analyst);
    expect(store.writeTo('users/user-123')?.data.balance).toBe(15_000);
  });

  it.each([
    ['conta inexistente', undefined, 'Conta não encontrada.'],
    ['dados inválidos', { ...accountData, cpf: '11111111111' }, 'inconsistentes'],
    ['conta já aprovada', { ...accountData, accountStatus: 'APPROVED' }, 'já foi analisada'],
    ['sem documento KYC', { ...accountData, kycDocumentUrl: undefined }, 'documento'],
  ])('bloqueia sem gravar nada: %s', async (_, data, message) => {
    if (data) store.docs.set('users/user-123', data);
    else store.docs.delete('users/user-123');

    const attempt = approveKyc(db, 'user-123', analyst);
    await expect(attempt).rejects.toBeInstanceOf(DomainError);
    await expect(attempt).rejects.toThrow(message);
    expect(store.writes).toHaveLength(0);
  });
});

describe('rejectKyc', () => {
  const reason = 'Documento ilegível e foto cortada';

  it('reprova com motivo e registra auditoria, sem lançamento nem alteração de saldo', async () => {
    await rejectKyc(db, 'user-123', reason, analyst);

    expect(store.writes).toHaveLength(2);
    expect(store.writeTo('users/user-123')?.data).toEqual({
      accountStatus: 'REJECTED',
      rejectionReason: reason,
      updatedAt: FIXED_NOW,
    });
    expect(store.writeTo('audit_logs/kyc-user-123')?.data).toMatchObject({
      action: 'KYC_REJECTED',
      notes: reason,
      analystId: 'analyst-1',
    });
    expect(store.writeTo('audit_logs/kyc-user-123')?.data).not.toHaveProperty('amount', 10_000);
  });

  it('permite reprovar conta pendente sem documento', async () => {
    store.docs.set('users/user-123', { ...accountData, kycDocumentUrl: undefined });
    await expect(rejectKyc(db, 'user-123', reason, analyst)).resolves.toBeUndefined();
  });

  it('bloqueia conta já analisada', async () => {
    store.docs.set('users/user-123', { ...accountData, accountStatus: 'REJECTED' });
    await expect(rejectKyc(db, 'user-123', reason, analyst)).rejects.toThrow('já foi analisada');
    expect(store.writes).toHaveLength(0);
  });
});
